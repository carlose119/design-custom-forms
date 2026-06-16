import bcrypt from "bcrypt";
import { z } from "zod";
import { AppError } from "../lib/errors.js";
import type { AuthRepo } from "@repo/db";
import type { Mailer } from "../lib/mailer.js";
import type { AppLucia } from "../lib/lucia.js";
import type { Context } from "hono";

// ── Validation schemas ────────────────────────────────────────────────────────

const BCRYPT_COST = 12;

const RegisterSchema = z.object({
  email: z.string().email("Invalid email address"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .regex(/\d/, "Password must contain at least one number"),
});

const LoginSchema = z.object({
  email: z.string().email("Invalid email address"),
  password: z.string().min(1, "Password is required"),
});

const ConfirmEmailSchema = z.object({
  token: z.string().min(1, "Token is required"),
});

const ResetRequestSchema = z.object({
  email: z.string().email("Invalid email address"),
});

const ResetConfirmSchema = z.object({
  token: z.string().min(1, "Token is required"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .regex(/\d/, "Password must contain at least one number"),
});

// ── Service factory ───────────────────────────────────────────────────────────

export interface AuthServiceDeps {
  authRepo: AuthRepo;
  mailer: Mailer;
  lucia: AppLucia;
}

export function createAuthService(deps: AuthServiceDeps) {
  const { authRepo, mailer, lucia } = deps;

  return {
    /**
     * Register a new user.
     * - Validates email + password (min 8 chars + 1 number)
     * - Checks for duplicate email
     * - Hashes with bcrypt cost 12
     * - Creates user row
     * - Issues email confirmation token (fire-and-forget)
     */
    async register(
      body: unknown
    ): Promise<{ userId: string; sessionCookie: ReturnType<AppLucia["createSessionCookie"]> }> {
      const parsed = RegisterSchema.safeParse(body);
      if (!parsed.success) {
        const msg = parsed.error.errors.map((e) => e.message).join("; ");
        throw AppError.validation(msg);
      }
      const { email, password } = parsed.data;

      const existing = await authRepo.findUserByEmail(email);
      if (existing) throw AppError.emailTaken();

      const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
      const { id: userId } = await authRepo.createUser({ email, passwordHash });

      // Issue confirmation token and email (fire-and-forget — do not await)
      authRepo
        .createToken({ userId, purpose: "email_confirm", ttlMs: 60 * 60 * 1000 })
        .then(({ rawToken }) => mailer.sendConfirmation(email, rawToken))
        .catch((err: unknown) => {
          console.error("[auth-service] Failed to send confirmation email:", err);
        });

      // Create an initial session so the user is logged in immediately
      const session = await lucia.createSession(userId, {});
      const sessionCookie = lucia.createSessionCookie(session.id);
      return { userId, sessionCookie };
    },

    /**
     * Confirm email via token.
     */
    async confirmEmail(body: unknown): Promise<{ confirmed: true }> {
      const parsed = ConfirmEmailSchema.safeParse(body);
      if (!parsed.success) {
        throw AppError.validation(parsed.error.errors.map((e) => e.message).join("; "));
      }
      const { token } = parsed.data;

      const tokenRow = await authRepo.findToken(token);
      if (!tokenRow || tokenRow.purpose !== "email_confirm") {
        throw AppError.invalidToken();
      }
      if (tokenRow.usedAt !== null) throw AppError.invalidToken();
      if (tokenRow.expiresAt < new Date()) throw AppError.tokenExpired();

      await authRepo.markTokenUsed(tokenRow.id);
      await authRepo.confirmEmail(tokenRow.userId);

      return { confirmed: true };
    },

    /**
     * Login with email + password.
     * Gate: email must be confirmed (D6).
     */
    async login(
      body: unknown
    ): Promise<{ userId: string; sessionCookie: ReturnType<AppLucia["createSessionCookie"]> }> {
      const parsed = LoginSchema.safeParse(body);
      if (!parsed.success) {
        throw AppError.validation(parsed.error.errors.map((e) => e.message).join("; "));
      }
      const { email, password } = parsed.data;

      const user = await authRepo.findUserByEmail(email);
      if (!user) throw AppError.invalidCredentials();

      const valid = await bcrypt.compare(password, user.passwordHash);
      if (!valid) throw AppError.invalidCredentials();

      if (!user.emailConfirmedAt) throw AppError.emailNotConfirmed();

      const session = await lucia.createSession(user.id, {});
      const sessionCookie = lucia.createSessionCookie(session.id);
      return { userId: user.id, sessionCookie };
    },

    /**
     * Logout — invalidate the session and clear the cookie.
     */
    async logout(sessionId: string): Promise<void> {
      await lucia.invalidateSession(sessionId);
    },

    /**
     * Request a password reset.
     * Always returns 202 regardless of whether the email exists (no enumeration).
     */
    async requestReset(body: unknown): Promise<void> {
      const parsed = ResetRequestSchema.safeParse(body);
      if (!parsed.success) {
        // Swallow validation errors to avoid email enumeration
        return;
      }
      const { email } = parsed.data;

      const user = await authRepo.findUserByEmail(email);
      if (!user || !user.emailConfirmedAt) return; // silent — no enumeration

      authRepo
        .createToken({ userId: user.id, purpose: "password_reset", ttlMs: 60 * 60 * 1000 })
        .then(({ rawToken }) => mailer.sendReset(email, rawToken))
        .catch((err: unknown) => {
          console.error("[auth-service] Failed to send reset email:", err);
        });
    },

    /**
     * Confirm a password reset.
     * Validates token, updates password, invalidates all sessions.
     */
    async confirmReset(body: unknown): Promise<{ reset: true }> {
      const parsed = ResetConfirmSchema.safeParse(body);
      if (!parsed.success) {
        throw AppError.validation(parsed.error.errors.map((e) => e.message).join("; "));
      }
      const { token, password } = parsed.data;

      const tokenRow = await authRepo.findToken(token);
      if (!tokenRow || tokenRow.purpose !== "password_reset") {
        throw AppError.invalidToken();
      }
      if (tokenRow.usedAt !== null) throw AppError.invalidToken();
      if (tokenRow.expiresAt < new Date()) throw AppError.tokenExpired();

      await authRepo.markTokenUsed(tokenRow.id);

      const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
      await authRepo.updatePassword(tokenRow.userId, passwordHash);

      // Invalidate all sessions after password reset (defense for shared devices)
      await authRepo.deleteAllSessions(tokenRow.userId);

      return { reset: true };
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;

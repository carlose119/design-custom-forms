import { eq, and, isNull } from "drizzle-orm";
import { createHash, randomBytes } from "crypto";
import type { DbClient } from "../client";
import { users } from "../schema/users";
import { authTokens } from "../schema/auth-tokens";
import { sessions } from "../schema/sessions";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface CreateUserInput {
  email: string;
  passwordHash: string;
}

export interface UserRow {
  id: string;
  email: string;
  passwordHash: string;
  emailConfirmedAt: Date | null;
  createdAt: Date;
}

export interface TokenRow {
  id: string;
  userId: string;
  tokenHash: string;
  purpose: "email_confirm" | "password_reset";
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

export interface CreateTokenInput {
  userId: string;
  purpose: "email_confirm" | "password_reset";
  /** TTL in milliseconds from now */
  ttlMs: number;
}

export interface CreateTokenResult {
  /** Raw token (send this to the user via email) */
  rawToken: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function hashToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

function generateRawToken(): string {
  return randomBytes(32).toString("hex");
}

// ── Repository factory ────────────────────────────────────────────────────────

/**
 * createAuthRepo — all database operations for the authentication domain.
 * Takes a DbClient (internal Drizzle handle) — never exported from packages/db/index.ts.
 */
export function createAuthRepo(db: DbClient) {
  return {
    /**
     * Insert a new user row.
     * Returns the UUID assigned by the database.
     */
    async createUser(input: CreateUserInput): Promise<{ id: string }> {
      await db.insert(users).values({
        email: input.email,
        passwordHash: input.passwordHash,
      });
      // MySQL UUID() default; retrieve the row we just inserted by email
      const [row] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, input.email))
        .limit(1);
      if (!row) throw new Error("User creation failed: row not found after insert");
      return { id: row.id };
    },

    /** Lookup a user by email. Returns undefined if not found. */
    async findUserByEmail(email: string): Promise<UserRow | undefined> {
      const [row] = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      return row as UserRow | undefined;
    },

    /** Lookup a user by id. Returns undefined if not found. */
    async findUserById(id: string): Promise<UserRow | undefined> {
      const [row] = await db
        .select()
        .from(users)
        .where(eq(users.id, id))
        .limit(1);
      return row as UserRow | undefined;
    },

    /**
     * Generate a 32-byte random token, store its sha256 hash, and return the
     * raw token to send to the user.
     */
    async createToken(input: CreateTokenInput): Promise<CreateTokenResult> {
      const rawToken = generateRawToken();
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + input.ttlMs);

      await db.insert(authTokens).values({
        userId: input.userId,
        tokenHash,
        purpose: input.purpose,
        expiresAt,
      });

      return { rawToken };
    },

    /**
     * Find a token row by raw token value (computes sha256 internally).
     * Returns undefined if no matching row.
     */
    async findToken(rawToken: string): Promise<TokenRow | undefined> {
      const tokenHash = hashToken(rawToken);
      const [row] = await db
        .select()
        .from(authTokens)
        .where(eq(authTokens.tokenHash, tokenHash))
        .limit(1);
      return row as TokenRow | undefined;
    },

    /** Mark a token as used (single-use enforcement). */
    async markTokenUsed(tokenId: string): Promise<void> {
      await db
        .update(authTokens)
        .set({ usedAt: new Date() })
        .where(eq(authTokens.id, tokenId));
    },

    /** Set email_confirmed_at to now for a user. */
    async confirmEmail(userId: string): Promise<void> {
      await db
        .update(users)
        .set({ emailConfirmedAt: new Date() })
        .where(and(eq(users.id, userId), isNull(users.emailConfirmedAt)));
    },

    /** Update password_hash for a user. */
    async updatePassword(userId: string, passwordHash: string): Promise<void> {
      await db.update(users).set({ passwordHash }).where(eq(users.id, userId));
    },

    /** Delete all session rows for a user (used after password reset). */
    async deleteAllSessions(userId: string): Promise<void> {
      await db.delete(sessions).where(eq(sessions.userId, userId));
    },
  };
}

export type AuthRepo = ReturnType<typeof createAuthRepo>;

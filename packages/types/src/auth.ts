import { z } from "zod";

// Registration request
export const RegisterSchema = z.object({
  email: z.string().email("Invalid email address"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password is too long"),
});

export type RegisterInput = z.infer<typeof RegisterSchema>;

// Login request
export const LoginSchema = z.object({
  email: z.string().email("Invalid email address"),
  password: z.string().min(1, "Password is required"),
});

export type LoginInput = z.infer<typeof LoginSchema>;

// Email confirmation
export const ConfirmEmailSchema = z.object({
  token: z.string().min(1, "Confirmation token is required"),
});

export type ConfirmEmailInput = z.infer<typeof ConfirmEmailSchema>;

// Password reset request
export const ResetPasswordRequestSchema = z.object({
  email: z.string().email("Invalid email address"),
});

export type ResetPasswordRequestInput = z.infer<typeof ResetPasswordRequestSchema>;

// Password reset confirmation
export const ResetPasswordConfirmSchema = z.object({
  token: z.string().min(1, "Reset token is required"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password is too long"),
});

export type ResetPasswordConfirmInput = z.infer<typeof ResetPasswordConfirmSchema>;

// User model (safe — never includes password_hash)
export const UserSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  emailConfirmedAt: z.date().nullable().optional(),
  createdAt: z.date().optional(),
});

export type User = z.infer<typeof UserSchema>;

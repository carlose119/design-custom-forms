/**
 * Mailer — email provider adapter (D7).
 *
 * Exposes a narrow interface so the auth service never depends on a specific
 * email SDK. Switch providers by swapping the implementation, not the callers.
 *
 * - ResendMailer: production implementation (uses the Resend SDK).
 * - ConsoleMailer: dev / test implementation (logs to stdout; no network).
 */

export interface Mailer {
  sendConfirmation(to: string, token: string): Promise<void>;
  sendReset(to: string, token: string): Promise<void>;
}

// ── ConsoleMailer ─────────────────────────────────────────────────────────────

/**
 * Console-only mailer for dev and test environments.
 * Logs the email content to stdout so developers can grab confirmation /
 * reset tokens without running a real mail server.
 */
export class ConsoleMailer implements Mailer {
  async sendConfirmation(to: string, token: string): Promise<void> {
    console.log(
      `[ConsoleMailer] CONFIRMATION EMAIL\n  To: ${to}\n  Token: ${token}\n  URL: http://localhost:3000/auth/confirm?token=${token}`
    );
  }

  async sendReset(to: string, token: string): Promise<void> {
    console.log(
      `[ConsoleMailer] PASSWORD RESET EMAIL\n  To: ${to}\n  Token: ${token}\n  URL: http://localhost:3000/auth/reset?token=${token}`
    );
  }
}

// ── ResendMailer ──────────────────────────────────────────────────────────────

/**
 * Production mailer powered by Resend.
 * Configured via the RESEND_API_KEY environment variable.
 * The from address defaults to "noreply@forms.example.com" — override via
 * MAIL_FROM_ADDRESS env var.
 */
export class ResendMailer implements Mailer {
  private apiKey: string;
  private fromAddress: string;

  constructor() {
    const apiKey = process.env["RESEND_API_KEY"];
    if (!apiKey) {
      throw new Error("RESEND_API_KEY environment variable is required for ResendMailer");
    }
    this.apiKey = apiKey;
    this.fromAddress = process.env["MAIL_FROM_ADDRESS"] ?? "noreply@forms.example.com";
  }

  async sendConfirmation(to: string, token: string): Promise<void> {
    const { Resend } = await import("resend");
    const resend = new Resend(this.apiKey);
    const confirmUrl = `${process.env["WEB_URL"] ?? "http://localhost:3000"}/auth/confirm?token=${token}`;

    await resend.emails.send({
      from: this.fromAddress,
      to,
      subject: "Confirm your email address",
      html: `<p>Click the link below to confirm your email address:</p>
             <p><a href="${confirmUrl}">${confirmUrl}</a></p>
             <p>This link expires in 1 hour.</p>`,
    });
  }

  async sendReset(to: string, token: string): Promise<void> {
    const { Resend } = await import("resend");
    const resend = new Resend(this.apiKey);
    const resetUrl = `${process.env["WEB_URL"] ?? "http://localhost:3000"}/auth/reset?token=${token}`;

    await resend.emails.send({
      from: this.fromAddress,
      to,
      subject: "Reset your password",
      html: `<p>Click the link below to reset your password:</p>
             <p><a href="${resetUrl}">${resetUrl}</a></p>
             <p>This link expires in 1 hour. If you did not request a reset, ignore this email.</p>`,
    });
  }
}

/**
 * Factory — returns the appropriate Mailer for the current environment.
 */
export function createMailer(): Mailer {
  if (process.env["NODE_ENV"] === "production") {
    return new ResendMailer();
  }
  return new ConsoleMailer();
}

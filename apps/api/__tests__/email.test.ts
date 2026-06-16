import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/**
 * Email service tests.
 * - In dev/test (NODE_ENV !== 'production'): logs to console, never calls Resend.
 * - The Resend SDK is never imported in test mode.
 */

describe("ConsoleMailer (dev/test mode)", () => {
  let consoleSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    process.env["NODE_ENV"] = "test";
  });

  afterEach(() => {
    consoleSpy.mockRestore();
  });

  it("logs confirmation email to console instead of sending", async () => {
    const { ConsoleMailer } = await import("../src/lib/mailer.js");
    const mailer = new ConsoleMailer();
    await mailer.sendConfirmation("user@example.com", "abc123token");

    expect(consoleSpy).toHaveBeenCalled();
    const output = consoleSpy.mock.calls.flat().join(" ");
    expect(output).toContain("user@example.com");
    expect(output).toContain("abc123token");
  });

  it("logs reset email to console instead of sending", async () => {
    const { ConsoleMailer } = await import("../src/lib/mailer.js");
    const mailer = new ConsoleMailer();
    await mailer.sendReset("user@example.com", "resettoken456");

    expect(consoleSpy).toHaveBeenCalled();
    const output = consoleSpy.mock.calls.flat().join(" ");
    expect(output).toContain("user@example.com");
    expect(output).toContain("resettoken456");
  });

  it("resolves to void (does not throw)", async () => {
    const { ConsoleMailer } = await import("../src/lib/mailer.js");
    const mailer = new ConsoleMailer();
    await expect(mailer.sendConfirmation("a@b.com", "tok")).resolves.toBeUndefined();
    await expect(mailer.sendReset("a@b.com", "tok")).resolves.toBeUndefined();
  });
});

describe("Mailer interface contract", () => {
  it("ConsoleMailer satisfies Mailer interface", async () => {
    const { ConsoleMailer } = await import("../src/lib/mailer.js");
    const mailer = new ConsoleMailer();
    expect(typeof mailer.sendConfirmation).toBe("function");
    expect(typeof mailer.sendReset).toBe("function");
  });
});

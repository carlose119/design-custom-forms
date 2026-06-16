import { describe, it, expect } from "vitest";
import { createApp } from "../src/app.js";

/**
 * NFR-5: Security headers must be present on all API responses.
 */

describe("Security headers (NFR-5)", () => {
  const app = createApp();

  it("sets X-Content-Type-Options: nosniff on every response", async () => {
    const res = await app.request("/health");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("sets X-Frame-Options: DENY on every response", async () => {
    const res = await app.request("/health");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
  });

  it("sets Referrer-Policy on every response", async () => {
    const res = await app.request("/health");
    expect(res.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
  });

  it("sets Strict-Transport-Security on every response", async () => {
    const res = await app.request("/health");
    expect(res.headers.get("strict-transport-security")).toBe(
      "max-age=31536000; includeSubDomains"
    );
  });

  it("sets Content-Security-Policy on every response", async () => {
    const res = await app.request("/health");
    expect(res.headers.get("content-security-policy")).toBe(
      "default-src 'none'; frame-ancestors 'none'"
    );
  });

  it("does not set Access-Control-Allow-Origin for unknown origins", async () => {
    const res = await app.request("/health", {
      headers: { origin: "https://evil.com" },
    });
    // Should NOT set ACAO for unknown origins
    const acao = res.headers.get("access-control-allow-origin");
    expect(acao).not.toBe("https://evil.com");
    expect(acao).not.toBe("*");
  });

  it("sets Access-Control-Allow-Origin for the known web origin", async () => {
    const originalEnv = process.env["WEB_ORIGIN"];
    process.env["WEB_ORIGIN"] = "http://localhost:3000";

    const res = await app.request("/health", {
      headers: { origin: "http://localhost:3000" },
    });

    expect(res.headers.get("access-control-allow-origin")).toBe("http://localhost:3000");
    process.env["WEB_ORIGIN"] = originalEnv;
  });
});

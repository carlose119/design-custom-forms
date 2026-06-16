import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";
const apiOrigin = process.env["NEXT_PUBLIC_API_URL"] ?? "http://localhost:3001";

const nextConfig: NextConfig = {
  // Security headers applied to all routes (C5)
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          // Prevent clickjacking (C5)
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          // Prevent MIME-type sniffing (C5)
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          // HTTPS-only for 1 year, include subdomains, opt into preload list (C5)
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains; preload",
          },
          // Limit referrer info sent cross-origin (C5)
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          // Content Security Policy (C5)
          // Tightened per slice as inline scripts/styles are replaced with hashes.
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              // unsafe-eval/unsafe-inline needed in dev for webpack HMR eval and Next's inline bootstrap scripts; production keeps the strict policy
              isDev ? "script-src 'self' 'unsafe-eval' 'unsafe-inline'" : "script-src 'self'",
              "style-src 'self' 'unsafe-inline'", // unsafe-inline needed for Tailwind JIT in dev; replace with hash in prod
              "img-src 'self' data:",
              "font-src 'self'",
              // the API is a separate origin (different port), and the dev HMR websocket needs an explicit allowance too
              isDev
                ? `connect-src 'self' ${apiOrigin} ws://127.0.0.1:* ws://localhost:*`
                : `connect-src 'self' ${apiOrigin}`,
              "frame-ancestors 'none'",
              "base-uri 'self'",
              "form-action 'self'",
            ].join("; "),
          },
        ],
      },
    ];
  },
};

export default nextConfig;

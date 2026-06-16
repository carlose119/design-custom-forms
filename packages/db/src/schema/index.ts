// Schema barrel — re-exports all Drizzle table definitions
// Used by drizzle-kit for migration generation and by src/client.ts
// Note: drizzle-kit uses a CJS bundler internally; the .js extensions here
// are resolved by TypeScript's NodeNext mode for the runtime (dist/), and
// drizzle-kit resolves them as .ts at codegen time via its own bundler.
export * from "./users";
export * from "./sessions";
export * from "./auth-tokens";
export * from "./forms";
export * from "./fields";
export * from "./responses";
export * from "./response-data";

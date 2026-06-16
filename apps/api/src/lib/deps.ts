import {
  createDbClient,
  createAuthRepo,
  createResponseRepo,
  createExportRepo,
  createPublicFormRepo,
  withOwner,
} from "@repo/db";
import type { AppDeps } from "../app.js";
import { createLucia } from "./lucia.js";
import { createMailer } from "./mailer.js";
import { createRateLimiter } from "./rate-limit.js";
import { redis } from "./redis.js";

/**
 * buildAppDeps — production composition root.
 * Assembles real DB/Redis/Lucia/Mailer instances from process.env.
 */
export function buildAppDeps(): AppDeps {
  const db = createDbClient({
    host: process.env["DB_HOST"] ?? "127.0.0.1",
    port: Number(process.env["DB_PORT"] ?? 3306),
    user: process.env["DB_USER"] ?? "root",
    password: process.env["DB_PASSWORD"] ?? "",
    database: process.env["DB_NAME"] ?? "design_custom_forms",
  });

  return {
    authRepo: createAuthRepo(db),
    mailer: createMailer(),
    lucia: createLucia(db),
    rateLimiter: createRateLimiter(redis),
    db,
    withOwner,
    publicRepo: createPublicFormRepo(db),
    responseRepo: createResponseRepo(db),
    exportRepo: createExportRepo(db),
  };
}

import { DrizzleMySQLAdapter } from "@lucia-auth/adapter-drizzle";
import type { Adapter } from "lucia";
import type { DbClient } from "./client";
import { sessions } from "./schema/sessions";
import { users } from "./schema/users";

/**
 * createLuciaAdapter — builds the Lucia v3 Drizzle MySQL adapter.
 *
 * Constructed here (inside the Node10-resolved program) so apps/api never
 * needs to import drizzle-orm types directly to satisfy
 * @lucia-auth/adapter-drizzle's constructor signature — see tsconfig dual
 * drizzle-orm resolution note in withOwner.ts/client.ts.
 */
export function createLuciaAdapter(db: DbClient): Adapter {
  return new DrizzleMySQLAdapter(db, sessions, users);
}

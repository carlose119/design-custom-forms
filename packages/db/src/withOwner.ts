/**
 * withOwner — ownership-scoped query helper (C1/C2 invariant)
 *
 * OwnerId is a branded string type so a raw userId string cannot be passed
 * accidentally. Only middleware/auth.ts (in apps/api) may produce an OwnerId
 * by calling asOwnerId() after validating a session.
 *
 * Every method on the returned object guarantees that forms.user_id = userId
 * is part of the WHERE / JOIN predicate.
 */

import type { DbClient } from "./client";
import { createFormRepo } from "./repositories/form-repo";
import { createFieldRepo } from "./repositories/field-repo";

// Branded type — prevents a plain string from being used as an OwnerId.
export type OwnerId = string & { readonly __brand: "OwnerId" };

/**
 * Cast a validated session userId to OwnerId.
 * ONLY called from apps/api/src/middleware/auth.ts after session validation.
 * Never exposed in packages/db/index.ts.
 */
export function asOwnerId(userId: string): OwnerId {
  return userId as OwnerId;
}

/**
 * withOwner — creates ownership-scoped repository accessors.
 *
 * Signature: withOwner(db, ownerId) — requires a DrizzleClient so the
 * factory can be called with a test-injectable mock DB in API tests.
 *
 * Returns:
 *   - forms: form-repo (all methods filter by ownerId)
 *   - fields: field-repo (all methods verify form ownership)
 */
export function withOwner(db: DbClient, ownerId: OwnerId) {
  return {
    forms: createFormRepo(db, ownerId),
    fields: createFieldRepo(db, ownerId),
  };
}

export type WithOwner = typeof withOwner;

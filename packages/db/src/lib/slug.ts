import { eq } from "drizzle-orm";
import type { DbClient } from "../client";
import { forms } from "../schema/forms";

/**
 * generateSlug — convert a title into a URL-safe kebab-case slug.
 *
 * Steps:
 *  1. Normalize unicode to ASCII (strip combining marks)
 *  2. Lowercase
 *  3. Replace non-alphanumeric sequences with hyphens
 *  4. Collapse consecutive hyphens
 *  5. Trim leading/trailing hyphens
 */
export function generateSlug(title: string): string {
  return title
    // Normalize unicode → remove accents/combining chars
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    // Lowercase
    .toLowerCase()
    // Replace non-alphanumeric (and non-hyphen) with hyphen
    .replace(/[^a-z0-9]+/g, "-")
    // Collapse consecutive hyphens
    .replace(/-{2,}/g, "-")
    // Trim leading and trailing hyphens
    .replace(/^-+|-+$/g, "");
}

/**
 * ensureUniqueSlug — check DB for slug collision; retry with a 4-hex suffix.
 *
 * On each collision, appends a fresh 4-character random hex suffix.
 * Throws after maxRetries exhausted (default 5) → caller maps to 500.
 */
export async function ensureUniqueSlug(
  db: DbClient,
  base: string,
  maxRetries = 5
): Promise<string> {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const candidate =
      attempt === 0 ? base : `${base}-${generateSuffix()}`;

    const rows = await db
      .select({ slug: forms.slug })
      .from(forms)
      .where(eq(forms.slug, candidate))
      .limit(1);

    if (rows.length === 0) {
      return candidate;
    }
  }

  throw new Error(
    `Slug collision: could not generate a unique slug from "${base}" after ${maxRetries} retries`
  );
}

/**
 * Generate a 4-character random lowercase hex string.
 * Using crypto.randomBytes is overkill for slugs — Math.random is fine here.
 */
function generateSuffix(): string {
  return Math.floor(Math.random() * 0xffff)
    .toString(16)
    .padStart(4, "0");
}

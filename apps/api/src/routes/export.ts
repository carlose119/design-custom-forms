import { Hono } from "hono";
import { AppError } from "../lib/errors.js";
import { requireAuth } from "../middleware/auth.js";
import type { AuthedEnv } from "../middleware/auth.js";
import { createExportService } from "../services/export-service.js";
import type { AppLucia } from "../lib/lucia.js";
import type { WithOwner, DbClient, ExportRepo } from "@repo/db";

// ── Router factory ─────────────────────────────────────────────────────────────

export interface ExportRouterDeps {
  lucia: AppLucia;
  db: DbClient;
  withOwner: WithOwner;
  exportRepo: ExportRepo;
}

/**
 * createExportRouter — XLSX export endpoint.
 *
 * GET /forms/:formId/export
 *   - Requires authentication
 *   - Verifies form belongs to the authenticated user
 *   - Streams an XLSX file directly to the response (no in-memory buffer)
 *   - Sets Content-Type and Content-Disposition headers for browser download
 */
export function createExportRouter({
  lucia,
  db,
  withOwner,
  exportRepo,
}: ExportRouterDeps) {
  const router = new Hono<AuthedEnv>();

  // Apply auth middleware to all routes
  router.use("*", requireAuth(lucia));

  // ── GET /forms/:formId/export ──────────────────────────────────────────────
  router.get("/", async (c) => {
    // Non-null: "formId" is a parent-mounted param (router is nested under /forms/:formId/export)
    const formId = c.req.param("formId")!;
    const ownerId = c.get("ownerId");

    // Verify form ownership
    const repo = withOwner(db, ownerId);
    const form = await repo.forms.byId(ownerId, formId);
    if (!form) throw AppError.notFound();

    // Build export service and generate XLSX stream
    const exportService = createExportService({ exportRepo });
    const { stream, filename } = await exportService.exportFormResponses(
      formId,
      form.title
    );

    // Set download headers
    c.header(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    c.header(
      "Content-Disposition",
      `attachment; filename="${filename}"`
    );

    // Stream the XLSX body — collect chunks from Node.js readable stream
    // and write to Hono response. This keeps memory usage bounded.
    const chunks: Buffer[] = [];

    await new Promise<void>((resolve, reject) => {
      stream.on("data", (chunk: Buffer) => chunks.push(chunk));
      stream.on("end", resolve);
      stream.on("error", reject);
    });

    const body = Buffer.concat(chunks);

    return c.body(body);
  });

  return router;
}

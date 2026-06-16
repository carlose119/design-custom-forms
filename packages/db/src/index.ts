// @repo/db — public API
//
// Exports: schema definitions, client factory, ownership helper, auth repo,
//          form repo, field repo, and slug utilities.
// Does NOT export the raw db handle (DbClient is internal to packages/db).
// This enforces C1/C2: the only path to the database is through typed repos.

export * from "./schema/index";
export { createDbClient } from "./client";
export type { DbConfig, DbClient } from "./client";
export { withOwner, asOwnerId } from "./withOwner";
export type { OwnerId, WithOwner } from "./withOwner";
export { createAuthRepo } from "./repositories/auth-repo";
export type {
  AuthRepo,
  UserRow,
  TokenRow,
  CreateUserInput,
  CreateTokenInput,
  CreateTokenResult,
} from "./repositories/auth-repo";
export { createFormRepo } from "./repositories/form-repo";
export type {
  FormRepo,
  FormRow,
  CreateFormInput,
  UpdateFormInput,
} from "./repositories/form-repo";
export { createFieldRepo } from "./repositories/field-repo";
export type {
  FieldRepo,
  FieldRow,
  CreateFieldInput,
  UpdateFieldInput,
} from "./repositories/field-repo";
export { generateSlug, ensureUniqueSlug } from "./lib/slug";
export { createResponseRepo } from "./repositories/response-repo";
export type {
  ResponseRepo,
  ResponseRow,
  ResponseDataRow,
  ResponseWithData,
  FieldSnapshot,
  Answer,
} from "./repositories/response-repo";
export { createExportRepo } from "./repositories/export-repo";
export type {
  ExportRepo,
  ExportRow,
  ExportDataRow,
} from "./repositories/export-repo";
export { createPublicFormRepo } from "./repositories/public-form-repo";
export type {
  PublicFormRepo,
  PublicFormRow,
  PublicFieldRow,
} from "./repositories/public-form-repo";
export { createLuciaAdapter } from "./lucia-adapter";

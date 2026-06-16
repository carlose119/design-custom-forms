import {
  mysqlTable,
  char,
  datetime,
  mysqlEnum,
  uniqueIndex,
  index,
} from "drizzle-orm/mysql-core";
import { sql, relations } from "drizzle-orm";
import { users } from "./users";

export const authTokens = mysqlTable(
  "auth_tokens",
  {
    id: char("id", { length: 36 })
      .notNull()
      .default(sql`(UUID())`)
      .primaryKey(),
    userId: char("user_id", { length: 36 }).notNull(),
    // sha256(raw token) — never store raw token
    tokenHash: char("token_hash", { length: 64 }).notNull(),
    purpose: mysqlEnum("purpose", ["email_confirm", "password_reset"]).notNull(),
    expiresAt: datetime("expires_at").notNull(),
    usedAt: datetime("used_at"),
    createdAt: datetime("created_at")
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    uniqueIndex("uq_auth_tokens_hash").on(table.tokenHash),
    index("idx_auth_tokens_user_purpose").on(table.userId, table.purpose),
  ]
);

export const authTokensRelations = relations(authTokens, ({ one }) => ({
  user: one(users, {
    fields: [authTokens.userId],
    references: [users.id],
  }),
}));

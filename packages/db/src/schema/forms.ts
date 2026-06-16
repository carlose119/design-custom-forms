import {
  mysqlTable,
  char,
  varchar,
  text,
  datetime,
  mysqlEnum,
  index,
  uniqueIndex,
} from "drizzle-orm/mysql-core";
import { sql, relations } from "drizzle-orm";
import { users } from "./users";

export const forms = mysqlTable(
  "forms",
  {
    id: char("id", { length: 36 })
      .notNull()
      .default(sql`(UUID())`)
      .primaryKey(),
    // ownership anchor (C1/C2) — every isolation query joins/filters here
    userId: char("user_id", { length: 36 }).notNull(),
    title: varchar("title", { length: 255 }).notNull(),
    description: text("description"),
    // unique public identifier; DB-level UNIQUE handles slug race (Risk 4)
    slug: varchar("slug", { length: 100 }).notNull().unique(),
    status: mysqlEnum("status", ["draft", "published", "closed"])
      .notNull()
      .default("draft"),
    // US-13 configurable closed message
    closedMessage: varchar("closed_message", { length: 500 }),
    createdAt: datetime("created_at")
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    updatedAt: datetime("updated_at")
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`)
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    index("idx_forms_user_id").on(table.userId),
    // UNIQUE already creates an index; explicit per design §3
    uniqueIndex("idx_forms_slug").on(table.slug),
  ]
);

export const formsRelations = relations(forms, ({ one }) => ({
  user: one(users, {
    fields: [forms.userId],
    references: [users.id],
  }),
}));

import {
  mysqlTable,
  char,
  datetime,
  index,
} from "drizzle-orm/mysql-core";
import { sql, relations } from "drizzle-orm";
import { forms } from "./forms";

export const responses = mysqlTable(
  "responses",
  {
    id: char("id", { length: 36 })
      .notNull()
      .default(sql`(UUID())`)
      .primaryKey(),
    formId: char("form_id", { length: 36 }).notNull(),
    submittedAt: datetime("submitted_at")
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    index("idx_responses_form_id").on(table.formId),
    // composite index for paginated list sorted by submitted_at DESC (US-18)
    index("idx_responses_form_id_submitted_at").on(
      table.formId,
      table.submittedAt
    ),
  ]
);

export const responsesRelations = relations(responses, ({ one }) => ({
  form: one(forms, {
    fields: [responses.formId],
    references: [forms.id],
  }),
}));

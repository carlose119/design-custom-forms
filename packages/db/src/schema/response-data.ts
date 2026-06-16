import {
  mysqlTable,
  char,
  varchar,
  text,
  int,
  index,
} from "drizzle-orm/mysql-core";
import { sql, relations } from "drizzle-orm";
import { responses } from "./responses";

export const responseData = mysqlTable(
  "response_data",
  {
    id: char("id", { length: 36 })
      .notNull()
      .default(sql`(UUID())`)
      .primaryKey(),
    responseId: char("response_id", { length: 36 }).notNull(),
    // Intentionally NOT a hard FK to fields: field deletion must not destroy
    // historical responses (C4). The label snapshot is the source of truth.
    fieldId: char("field_id", { length: 36 }).notNull(),
    // Snapshot of fields.label at submission time (C4)
    fieldLabel: varchar("field_label", { length: 255 }).notNull(),
    // Snapshot of fields.position at submission time — for export column ordering
    fieldPosition: int("field_position").notNull().default(0),
    value: text("value"),
  },
  (table) => [
    index("idx_response_data_response_id").on(table.responseId),
  ]
);

export const responseDataRelations = relations(responseData, ({ one }) => ({
  response: one(responses, {
    fields: [responseData.responseId],
    references: [responses.id],
  }),
}));

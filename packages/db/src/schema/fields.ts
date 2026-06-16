import {
  mysqlTable,
  char,
  varchar,
  boolean,
  int,
  datetime,
  mysqlEnum,
  customType,
  index,
} from "drizzle-orm/mysql-core";
import { sql, relations } from "drizzle-orm";
import { forms } from "./forms";

// MariaDB's JSON type is a LONGTEXT alias, not a real JSON protocol type, so
// mysql2 never auto-parses it the way it does for true MySQL JSON columns.
// Drizzle's built-in json() column has no read-side mapper and relies on
// that driver auto-parsing, so on MariaDB it silently returns the raw JSON
// string instead of an array. This custom type parses/stringifies explicitly.
const jsonStringArray = customType<{ data: string[]; driverData: string }>({
  dataType() {
    return "json";
  },
  toDriver(value) {
    return JSON.stringify(value);
  },
  fromDriver(value) {
    return typeof value === "string" ? JSON.parse(value) : value;
  },
});

export const fields = mysqlTable(
  "fields",
  {
    id: char("id", { length: 36 })
      .notNull()
      .default(sql`(UUID())`)
      .primaryKey(),
    formId: char("form_id", { length: 36 }).notNull(),
    type: mysqlEnum("type", [
      "text",
      "email",
      "number",
      "textarea",
      "radio",
      "checkbox",
    ]).notNull(),
    label: varchar("label", { length: 255 }).notNull(),
    required: boolean("required").notNull().default(false),
    // radio/checkbox option choices — JSON (MariaDB 10.2+), NOT jsonb
    options: jsonStringArray("options"),
    // US-07 display order
    position: int("position").notNull().default(0),
    createdAt: datetime("created_at")
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    index("idx_fields_form_id").on(table.formId),
  ]
);

export const fieldsRelations = relations(fields, ({ one }) => ({
  form: one(forms, {
    fields: [fields.formId],
    references: [forms.id],
  }),
}));

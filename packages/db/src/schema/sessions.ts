import { mysqlTable, varchar, char, datetime, index } from "drizzle-orm/mysql-core";
import { sql, relations } from "drizzle-orm";
import { users } from "./users";

export const sessions = mysqlTable(
  "sessions",
  {
    id: varchar("id", { length: 255 }).notNull().primaryKey(),
    userId: char("user_id", { length: 36 }).notNull(),
    expiresAt: datetime("expires_at").notNull(),
  },
  (table) => [
    index("idx_sessions_user_id").on(table.userId),
  ]
);

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, {
    fields: [sessions.userId],
    references: [users.id],
  }),
}));

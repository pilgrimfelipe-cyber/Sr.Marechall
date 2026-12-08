import { sql } from "drizzle-orm";
import {
  date,
  index,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const personalRecords = pgTable(
  "personal_records",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    date: date("record_date", { mode: "string" }),
    amount: numeric("amount", { precision: 12, scale: 2 }),
    category: text("category"),
    status: text("status").notNull().default("open"),
    parentId: text("parent_id"),
    goalId: text("goal_id"),
    habitId: text("habit_id"),
    tags: jsonb("tags")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("personal_records_user_kind_idx").on(table.userId, table.kind),
    index("personal_records_user_date_idx").on(table.userId, table.date),
    index("personal_records_user_parent_idx").on(table.userId, table.parentId),
  ],
);

export type PersonalRecord = typeof personalRecords.$inferSelect;
export type NewPersonalRecord = typeof personalRecords.$inferInsert;

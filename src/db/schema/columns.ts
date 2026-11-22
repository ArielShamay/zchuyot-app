import { bigint, timestamp, uuid } from "drizzle-orm/pg-core";
import { households } from "./households";

/** Money column: integer agorot stored as bigint, surfaced as a JS number. */
export const agorot = (name: string) => bigint(name, { mode: "number" });

export const idCol = () => uuid("id").primaryKey().defaultRandom();

export const timestamps = () => ({
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const householdCol = () =>
  uuid("household_id")
    .notNull()
    .references(() => households.id, { onDelete: "cascade" });

import { sql } from "drizzle-orm";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

// D1 is SQLite: timestamps are integer epoch milliseconds, structured values
// are JSON text and ids are generated client-side.
export const appUsers = sqliteTable("app_users", {
    username: text("username").primaryKey(),
    passwordHash: text("password_hash").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
        .notNull()
        .$defaultFn(() => new Date()),
});

export const canvases = sqliteTable("canvases", {
    id: text("id")
        .primaryKey()
        .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id").notNull(),
    title: text("title").notNull().default("Untitled"),
    elements: text("elements", { mode: "json" })
        .$type<unknown>()
        .notNull()
        .default(sql`'[]'`),
    appState: text("app_state", { mode: "json" })
        .$type<Record<string, unknown>>()
        .notNull()
        .default(sql`'{}'`),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
        .notNull()
        .$defaultFn(() => new Date()),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
        .notNull()
        .$defaultFn(() => new Date()),
    isPublic: integer("is_public", { mode: "boolean" }).notNull().default(false),
});

export const canvasVersions = sqliteTable("canvas_versions", {
    id: text("id")
        .primaryKey()
        .$defaultFn(() => crypto.randomUUID()),
    canvasId: text("canvas_id")
        .notNull()
        .references(() => canvases.id, { onDelete: "cascade" }),
    title: text("title").notNull().default("Untitled"),
    elements: text("elements", { mode: "json" })
        .$type<unknown>()
        .notNull()
        .default(sql`'[]'`),
    appState: text("app_state", { mode: "json" })
        .$type<Record<string, unknown>>()
        .notNull()
        .default(sql`'{}'`),
    createdBy: text("created_by"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
        .notNull()
        .$defaultFn(() => new Date()),
});

export type Canvas = typeof canvases.$inferSelect;
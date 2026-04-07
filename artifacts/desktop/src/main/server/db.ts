import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import fs from "fs";
import path from "path";

export const sessionsTable = sqliteTable("sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  fileName: text("file_name"),
  filePath: text("file_path"),
  profile: text("profile"),
  status: text("status").notNull().default("created"),
  createdAt: text("created_at").notNull().default(sql`(datetime('now'))`),
  updatedAt: text("updated_at").notNull().default(sql`(datetime('now'))`),
});

export const pluginRunsTable = sqliteTable("plugin_runs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sessionId: integer("session_id").notNull(),
  pluginName: text("plugin_name").notNull(),
  category: text("category").notNull().default("misc"),
  profile: text("profile"),
  args: text("args"),
  status: text("status").notNull().default("pending"),
  output: text("output"),
  parsedOutput: text("parsed_output"),
  durationMs: integer("duration_ms"),
  startedAt: text("started_at"),
  completedAt: text("completed_at"),
  createdAt: text("created_at").notNull().default(sql`(datetime('now'))`),
});

export const timelineEventsTable = sqliteTable("timeline_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sessionId: integer("session_id").notNull(),
  timestamp: text("timestamp"),
  eventType: text("event_type").notNull(),
  description: text("description").notNull(),
  source: text("source").notNull(),
  data: text("data"),
});

let _db: ReturnType<typeof drizzle> | null = null;

export function initDb(dbPath: string): ReturnType<typeof drizzle> {
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const sqlite = new Database(dbPath);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      file_name TEXT,
      file_path TEXT,
      profile TEXT,
      status TEXT NOT NULL DEFAULT 'created',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS plugin_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
      plugin_name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'misc',
      profile TEXT,
      args TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      output TEXT,
      parsed_output TEXT,
      duration_ms INTEGER,
      started_at TEXT,
      completed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS timeline_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
      timestamp TEXT,
      event_type TEXT NOT NULL,
      description TEXT NOT NULL,
      source TEXT NOT NULL,
      data TEXT
    );
  `);

  _db = drizzle(sqlite);
  return _db;
}

export function getDb(): ReturnType<typeof drizzle> {
  if (!_db) throw new Error("Database not initialized. Call initDb() first.");
  return _db;
}

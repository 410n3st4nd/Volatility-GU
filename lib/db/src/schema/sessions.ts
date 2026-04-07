import { pgTable, text, serial, timestamp, integer } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const sessionsTable = pgTable("sessions", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  fileName: text("file_name"),
  filePath: text("file_path"),
  profile: text("profile"),
  status: text("status").notNull().default("created"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertSessionSchema = createInsertSchema(sessionsTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertSession = z.infer<typeof insertSessionSchema>;
export type Session = typeof sessionsTable.$inferSelect;

export const pluginRunsTable = pgTable("plugin_runs", {
  id: serial("id").primaryKey(),
  sessionId: integer("session_id").notNull().references(() => sessionsTable.id, { onDelete: "cascade" }),
  pluginName: text("plugin_name").notNull(),
  category: text("category").notNull().default("misc"),
  profile: text("profile"),
  args: text("args"),
  status: text("status").notNull().default("pending"),
  output: text("output"),
  parsedOutput: text("parsed_output"),
  durationMs: integer("duration_ms"),
  startedAt: timestamp("started_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertPluginRunSchema = createInsertSchema(pluginRunsTable).omit({ id: true, createdAt: true });
export type InsertPluginRun = z.infer<typeof insertPluginRunSchema>;
export type PluginRun = typeof pluginRunsTable.$inferSelect;

export const timelineEventsTable = pgTable("timeline_events", {
  id: serial("id").primaryKey(),
  sessionId: integer("session_id").notNull().references(() => sessionsTable.id, { onDelete: "cascade" }),
  timestamp: text("timestamp"),
  eventType: text("event_type").notNull(),
  description: text("description").notNull(),
  source: text("source").notNull(),
  data: text("data"),
});

export const insertTimelineEventSchema = createInsertSchema(timelineEventsTable).omit({ id: true });
export type InsertTimelineEvent = z.infer<typeof insertTimelineEventSchema>;
export type TimelineEvent = typeof timelineEventsTable.$inferSelect;

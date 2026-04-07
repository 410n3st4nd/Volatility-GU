import { Router } from "express";
import { eq, and } from "drizzle-orm";
import { getDb, sessionsTable, pluginRunsTable, timelineEventsTable } from "../db";
import { ALL_PLUGINS, categoryForPlugin } from "../plugins";
import { runVolatilityPlugin, extractTimelineEvents } from "../volatility";

const router = Router();

router.get("/plugins", (_req, res) => {
  res.json(ALL_PLUGINS);
});

router.get("/sessions/:id/runs", (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "invalid_params" });
    return;
  }
  const db = getDb();
  const runs = db
    .select()
    .from(pluginRunsTable)
    .where(eq(pluginRunsTable.sessionId, id))
    .orderBy(pluginRunsTable.createdAt)
    .all();
  res.json(runs);
});

router.post("/sessions/:id/runs", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "invalid_params" });
    return;
  }

  const { pluginName, profile, args } = req.body;
  if (!pluginName) {
    res.status(400).json({ error: "invalid_body", message: "pluginName is required" });
    return;
  }

  const db = getDb();
  const [session] = db.select().from(sessionsTable).where(eq(sessionsTable.id, id)).all();
  if (!session) {
    res.status(400).json({ error: "session_not_found" });
    return;
  }

  const category = categoryForPlugin(pluginName);
  const effectiveProfile = profile ?? session.profile ?? null;
  const startedAt = new Date().toISOString();

  const [run] = db
    .insert(pluginRunsTable)
    .values({
      sessionId: id,
      pluginName,
      category,
      profile: effectiveProfile ?? undefined,
      args: args ?? undefined,
      status: "running",
      startedAt,
    })
    .returning()
    .all();

  const filePath = session.filePath || "/demo/memory.dmp";

  try {
    const result = await runVolatilityPlugin(filePath, effectiveProfile, pluginName, args ?? "");
    const completedAt = new Date().toISOString();
    const durationMs =
      startedAt ? new Date(completedAt).getTime() - new Date(startedAt).getTime() : null;

    db.update(pluginRunsTable)
      .set({
        status: result.success ? "success" : "error",
        output: result.output,
        completedAt,
        durationMs: durationMs ?? undefined,
      })
      .where(eq(pluginRunsTable.id, run.id))
      .run();

    if (result.success && result.output) {
      const events = extractTimelineEvents(pluginName, result.output, category);
      if (events.length > 0) {
        db.insert(timelineEventsTable)
          .values(
            events.map((e) => ({
              sessionId: id,
              timestamp: e.timestamp ?? undefined,
              eventType: e.eventType,
              description: e.description,
              source: e.source,
              data: e.data ?? undefined,
            })),
          )
          .run();
      }
    }

    db.update(sessionsTable).set({ status: "ready" }).where(eq(sessionsTable.id, id)).run();

    const [updatedRun] = db
      .select()
      .from(pluginRunsTable)
      .where(eq(pluginRunsTable.id, run.id))
      .all();
    res.json(updatedRun);
  } catch (err) {
    db.update(pluginRunsTable)
      .set({ status: "error", output: String(err), completedAt: new Date().toISOString() })
      .where(eq(pluginRunsTable.id, run.id))
      .run();
    res.status(500).json({ error: "plugin_error", message: String(err) });
  }
});

router.get("/sessions/:id/runs/:runId", (req, res) => {
  const id = parseInt(req.params.id, 10);
  const runId = parseInt(req.params.runId, 10);
  if (isNaN(id) || isNaN(runId)) {
    res.status(400).json({ error: "invalid_params" });
    return;
  }
  const db = getDb();
  const [run] = db
    .select()
    .from(pluginRunsTable)
    .where(and(eq(pluginRunsTable.id, runId), eq(pluginRunsTable.sessionId, id)))
    .all();
  if (!run) {
    res.status(404).json({ error: "not_found" });
    return;
  }
  res.json(run);
});

router.get("/sessions/:id/timeline", (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "invalid_params" });
    return;
  }
  const db = getDb();
  const events = db
    .select()
    .from(timelineEventsTable)
    .where(eq(timelineEventsTable.sessionId, id))
    .orderBy(timelineEventsTable.timestamp)
    .all();
  res.json(events);
});

export default router;

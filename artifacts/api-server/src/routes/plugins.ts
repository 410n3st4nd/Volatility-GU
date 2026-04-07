import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, sessionsTable, pluginRunsTable, timelineEventsTable } from "@workspace/db";
import {
  ListRunsParams,
  RunPluginParams,
  RunPluginBody,
  GetRunParams,
  GetTimelineParams,
} from "@workspace/api-zod";
import { ALL_PLUGINS, categoryForPlugin } from "../lib/plugins";
import { runVolatilityPlugin, extractTimelineEvents } from "../lib/volatility";
import { logger } from "../lib/logger";

const router: IRouter = Router();

// List all available plugins (dictionary)
router.get("/plugins", async (_req, res): Promise<void> => {
  res.json(ALL_PLUGINS);
});

// List plugin runs for a session
router.get("/sessions/:id/runs", async (req, res): Promise<void> => {
  const params = ListRunsParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "invalid_params", message: params.error.message });
    return;
  }

  const runs = await db
    .select()
    .from(pluginRunsTable)
    .where(eq(pluginRunsTable.sessionId, params.data.id))
    .orderBy(pluginRunsTable.createdAt);

  res.json(runs);
});

// Run a plugin on a session
router.post("/sessions/:id/runs", async (req, res): Promise<void> => {
  const params = RunPluginParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "invalid_params", message: params.error.message });
    return;
  }

  const body = RunPluginBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "invalid_body", message: body.error.message });
    return;
  }

  const [session] = await db
    .select()
    .from(sessionsTable)
    .where(eq(sessionsTable.id, params.data.id));

  if (!session) {
    res.status(400).json({ error: "session_not_found", message: "Session not found" });
    return;
  }

  const pluginName = body.data.pluginName;
  const profile = body.data.profile ?? session.profile ?? null;
  const args = body.data.args ?? null;
  const category = categoryForPlugin(pluginName);

  // Create a run record in pending state
  const [run] = await db
    .insert(pluginRunsTable)
    .values({
      sessionId: params.data.id,
      pluginName,
      category,
      profile: profile ?? undefined,
      args: args ?? undefined,
      status: "running",
      startedAt: new Date(),
    })
    .returning();

  req.log.info({ runId: run.id, pluginName }, "Starting plugin run");

  // Execute asynchronously so we can respond with the run ID immediately
  // but we also need to wait for it since this is a synchronous HTTP flow
  const filePath = session.filePath || "/tmp/demo.dmp";

  try {
    const result = await runVolatilityPlugin(filePath, profile, pluginName, args ?? "");
    const completedAt = new Date();
    const durationMs = run.startedAt
      ? completedAt.getTime() - run.startedAt.getTime()
      : null;

    await db
      .update(pluginRunsTable)
      .set({
        status: result.success ? "success" : "error",
        output: result.output,
        completedAt,
        durationMs: durationMs ?? undefined,
      })
      .where(eq(pluginRunsTable.id, run.id));

    // Extract and store timeline events
    if (result.success && result.output) {
      const events = extractTimelineEvents(pluginName, result.output, category);
      if (events.length > 0) {
        await db.insert(timelineEventsTable).values(
          events.map(e => ({
            sessionId: params.data.id,
            timestamp: e.timestamp ?? undefined,
            eventType: e.eventType,
            description: e.description,
            source: e.source,
            data: e.data ?? undefined,
          }))
        );
      }
    }

    // Update session status
    await db
      .update(sessionsTable)
      .set({ status: "ready" })
      .where(eq(sessionsTable.id, params.data.id));

    const [updatedRun] = await db
      .select()
      .from(pluginRunsTable)
      .where(eq(pluginRunsTable.id, run.id));

    req.log.info({ runId: run.id, durationMs, success: result.success }, "Plugin run completed");
    res.json(updatedRun);
  } catch (err) {
    await db
      .update(pluginRunsTable)
      .set({
        status: "error",
        output: String(err),
        completedAt: new Date(),
      })
      .where(eq(pluginRunsTable.id, run.id));

    req.log.error({ runId: run.id, err }, "Plugin run failed");
    res.status(500).json({ error: "plugin_error", message: String(err) });
  }
});

// Get a specific plugin run
router.get("/sessions/:id/runs/:runId", async (req, res): Promise<void> => {
  const raw = {
    id: Array.isArray(req.params.id) ? req.params.id[0] : req.params.id,
    runId: Array.isArray(req.params.runId) ? req.params.runId[0] : req.params.runId,
  };

  const params = GetRunParams.safeParse(raw);
  if (!params.success) {
    res.status(400).json({ error: "invalid_params", message: params.error.message });
    return;
  }

  const [run] = await db
    .select()
    .from(pluginRunsTable)
    .where(
      and(
        eq(pluginRunsTable.id, params.data.runId),
        eq(pluginRunsTable.sessionId, params.data.id)
      )
    );

  if (!run) {
    res.status(404).json({ error: "not_found", message: "Run not found" });
    return;
  }

  res.json(run);
});

// Get timeline events for a session
router.get("/sessions/:id/timeline", async (req, res): Promise<void> => {
  const params = GetTimelineParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "invalid_params", message: params.error.message });
    return;
  }

  const events = await db
    .select()
    .from(timelineEventsTable)
    .where(eq(timelineEventsTable.sessionId, params.data.id))
    .orderBy(timelineEventsTable.timestamp);

  res.json(events);
});

export default router;

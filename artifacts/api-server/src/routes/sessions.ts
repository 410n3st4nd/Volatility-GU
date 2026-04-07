import { Router, type IRouter } from "express";
import { eq, desc } from "drizzle-orm";
import multer from "multer";
import path from "path";
import fs from "fs";
import { db, sessionsTable, pluginRunsTable } from "@workspace/db";
import {
  CreateSessionBody,
  GetSessionParams,
  DeleteSessionParams,
  UploadMemoryImageParams,
  DetectProfileParams,
  GetSessionSummaryParams,
} from "@workspace/api-zod";
import { detectProfile } from "../lib/volatility";
import { logger } from "../lib/logger";

const router: IRouter = Router();

const UPLOAD_DIR = process.env.UPLOAD_DIR || "/tmp/volatility_uploads";
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const unique = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, unique + path.extname(file.originalname));
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 4 * 1024 * 1024 * 1024 },
});

// Chunk storage — stored in memory temporarily per chunk
const chunkUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }, // 50 MB per chunk max
});

router.get("/sessions", async (req, res): Promise<void> => {
  const sessions = await db
    .select()
    .from(sessionsTable)
    .orderBy(desc(sessionsTable.createdAt));
  res.json(sessions);
});

router.post("/sessions", async (req, res): Promise<void> => {
  const parsed = CreateSessionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "validation_error", message: parsed.error.message });
    return;
  }

  const [session] = await db
    .insert(sessionsTable)
    .values({ name: parsed.data.name, status: "created" })
    .returning();

  req.log.info({ sessionId: session.id }, "Session created");
  res.status(201).json(session);
});

router.get("/sessions/:id", async (req, res): Promise<void> => {
  const params = GetSessionParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "invalid_params", message: params.error.message });
    return;
  }

  const [session] = await db
    .select()
    .from(sessionsTable)
    .where(eq(sessionsTable.id, params.data.id));

  if (!session) {
    res.status(404).json({ error: "not_found", message: "Session not found" });
    return;
  }

  res.json(session);
});

router.delete("/sessions/:id", async (req, res): Promise<void> => {
  const params = DeleteSessionParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "invalid_params", message: params.error.message });
    return;
  }

  const [session] = await db
    .delete(sessionsTable)
    .where(eq(sessionsTable.id, params.data.id))
    .returning();

  if (!session) {
    res.status(404).json({ error: "not_found", message: "Session not found" });
    return;
  }

  if (session.filePath && fs.existsSync(session.filePath)) {
    fs.unlinkSync(session.filePath);
  }

  // Clean up any leftover chunks
  const chunkDir = path.join(UPLOAD_DIR, `chunks_${params.data.id}`);
  if (fs.existsSync(chunkDir)) {
    fs.rmSync(chunkDir, { recursive: true, force: true });
  }

  res.sendStatus(204);
});

// Standard upload (for small files)
router.post("/sessions/:id/upload", upload.single("file"), async (req, res): Promise<void> => {
  const params = UploadMemoryImageParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "invalid_params", message: params.error.message });
    return;
  }

  if (!req.file) {
    res.status(400).json({ error: "no_file", message: "No file uploaded" });
    return;
  }

  const [session] = await db
    .select()
    .from(sessionsTable)
    .where(eq(sessionsTable.id, params.data.id));

  if (!session) {
    res.status(404).json({ error: "not_found", message: "Session not found" });
    return;
  }

  await db
    .update(sessionsTable)
    .set({
      fileName: req.file.originalname,
      filePath: req.file.path,
      status: "ready",
    })
    .where(eq(sessionsTable.id, params.data.id));

  req.log.info({ sessionId: params.data.id, fileName: req.file.originalname }, "Memory image uploaded");

  let detectedProfile: string | null = null;
  let profileSuggestions: string[] = [];
  let profileConfidence: string | null = null;
  try {
    const result = await detectProfile(req.file.path);
    detectedProfile = result.profile;
    profileSuggestions = result.suggestions;
    profileConfidence = result.confidence;
    if (result.profile) {
      await db
        .update(sessionsTable)
        .set({ profile: result.profile })
        .where(eq(sessionsTable.id, params.data.id));
      req.log.info({ sessionId: params.data.id, profile: result.profile }, "Profile auto-detected after upload");
    }
  } catch (err) {
    req.log.warn({ sessionId: params.data.id, err }, "Auto profile detection failed");
  }

  res.json({
    success: true,
    fileName: req.file.originalname,
    filePath: req.file.path,
    fileSize: req.file.size,
    profile: detectedProfile,
    profileSuggestions,
    profileConfidence,
  });
});

// Chunked upload — receive one chunk at a time
router.post("/sessions/:id/upload-chunk", chunkUpload.single("chunk"), async (req, res): Promise<void> => {
  const params = GetSessionParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "invalid_params", message: params.error.message });
    return;
  }

  if (!req.file || !req.file.buffer) {
    res.status(400).json({ error: "no_chunk", message: "No chunk data received" });
    return;
  }

  const chunkIndex = parseInt(req.body.chunkIndex ?? "0", 10);
  const totalChunks = parseInt(req.body.totalChunks ?? "1", 10);
  const fileName = req.body.fileName ?? "memory.raw";

  if (isNaN(chunkIndex) || isNaN(totalChunks)) {
    res.status(400).json({ error: "invalid_params", message: "chunkIndex and totalChunks must be numbers" });
    return;
  }

  const chunkDir = path.join(UPLOAD_DIR, `chunks_${params.data.id}`);
  if (!fs.existsSync(chunkDir)) {
    fs.mkdirSync(chunkDir, { recursive: true });
  }

  const chunkPath = path.join(chunkDir, `chunk_${chunkIndex}`);
  fs.writeFileSync(chunkPath, req.file.buffer);

  req.log.info({ sessionId: params.data.id, chunkIndex, totalChunks }, "Chunk received");
  res.json({ received: chunkIndex, totalChunks });
});

// Finalize chunked upload — assemble chunks and run profile detection
router.post("/sessions/:id/upload-finalize", async (req, res): Promise<void> => {
  const params = GetSessionParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "invalid_params", message: params.error.message });
    return;
  }

  const fileName = req.body.fileName ?? "memory.raw";
  const totalChunks = parseInt(req.body.totalChunks ?? "1", 10);

  const chunkDir = path.join(UPLOAD_DIR, `chunks_${params.data.id}`);
  if (!fs.existsSync(chunkDir)) {
    res.status(400).json({ error: "no_chunks", message: "No chunks found for this session" });
    return;
  }

  // Assemble chunks into final file
  const unique = Date.now() + "-" + Math.round(Math.random() * 1e9);
  const finalPath = path.join(UPLOAD_DIR, unique + path.extname(fileName));
  const writeStream = fs.createWriteStream(finalPath);

  try {
    for (let i = 0; i < totalChunks; i++) {
      const chunkPath = path.join(chunkDir, `chunk_${i}`);
      if (!fs.existsSync(chunkPath)) {
        res.status(400).json({ error: "missing_chunk", message: `Missing chunk ${i}` });
        return;
      }
      const chunkData = fs.readFileSync(chunkPath);
      writeStream.write(chunkData);
    }
    writeStream.end();
    await new Promise<void>((resolve, reject) => {
      writeStream.on("finish", resolve);
      writeStream.on("error", reject);
    });

    // Clean up chunks
    fs.rmSync(chunkDir, { recursive: true, force: true });
  } catch (err) {
    req.log.error({ sessionId: params.data.id, err }, "Failed to assemble chunks");
    res.status(500).json({ error: "assembly_failed", message: "Failed to assemble file chunks" });
    return;
  }

  const fileStats = fs.statSync(finalPath);

  await db
    .update(sessionsTable)
    .set({
      fileName,
      filePath: finalPath,
      status: "ready",
    })
    .where(eq(sessionsTable.id, params.data.id));

  req.log.info({ sessionId: params.data.id, fileName, fileSize: fileStats.size }, "Chunked upload finalized");

  // Auto-detect profile
  let detectedProfile: string | null = null;
  let profileSuggestions: string[] = [];
  let profileConfidence: string | null = null;
  try {
    const result = await detectProfile(finalPath);
    detectedProfile = result.profile;
    profileSuggestions = result.suggestions;
    profileConfidence = result.confidence;
    if (result.profile) {
      await db
        .update(sessionsTable)
        .set({ profile: result.profile })
        .where(eq(sessionsTable.id, params.data.id));
      req.log.info({ sessionId: params.data.id, profile: result.profile }, "Profile auto-detected after chunked upload");
    }
  } catch (err) {
    req.log.warn({ sessionId: params.data.id, err }, "Auto profile detection failed");
  }

  res.json({
    success: true,
    fileName,
    filePath: finalPath,
    fileSize: fileStats.size,
    profile: detectedProfile,
    profileSuggestions,
    profileConfidence,
  });
});

router.post("/sessions/:id/profile", async (req, res): Promise<void> => {
  const params = DetectProfileParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "invalid_params", message: params.error.message });
    return;
  }

  const [session] = await db
    .select()
    .from(sessionsTable)
    .where(eq(sessionsTable.id, params.data.id));

  if (!session) {
    res.status(404).json({ error: "not_found", message: "Session not found" });
    return;
  }

  const filePath = session.filePath || "/tmp/demo.dmp";
  const result = await detectProfile(filePath);

  if (result.profile) {
    await db
      .update(sessionsTable)
      .set({ profile: result.profile })
      .where(eq(sessionsTable.id, params.data.id));
  }

  res.json(result);
});

router.get("/sessions/:id/summary", async (req, res): Promise<void> => {
  const params = GetSessionSummaryParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "invalid_params", message: params.error.message });
    return;
  }

  const [session] = await db
    .select()
    .from(sessionsTable)
    .where(eq(sessionsTable.id, params.data.id));

  if (!session) {
    res.status(404).json({ error: "not_found", message: "Session not found" });
    return;
  }

  const runs = await db
    .select()
    .from(pluginRunsTable)
    .where(eq(pluginRunsTable.sessionId, params.data.id));

  const successfulRuns = runs.filter(r => r.status === "success").length;
  const failedRuns = runs.filter(r => r.status === "error").length;

  const pluginsByCategory: Record<string, number> = {};
  for (const run of runs) {
    pluginsByCategory[run.category] = (pluginsByCategory[run.category] || 0) + 1;
  }

  const lastRun = runs.reduce((latest, run) => {
    if (!run.completedAt) return latest;
    if (!latest) return run.completedAt;
    return run.completedAt > latest ? run.completedAt : latest;
  }, null as Date | null);

  res.json({
    sessionId: params.data.id,
    totalRuns: runs.length,
    successfulRuns,
    failedRuns,
    pluginsByCategory,
    lastRunAt: lastRun?.toISOString() ?? null,
    profile: session.profile,
  });
});

export default router;

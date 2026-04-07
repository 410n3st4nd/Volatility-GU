import { Router } from "express";
import { eq, desc } from "drizzle-orm";
import multer from "multer";
import path from "path";
import fs from "fs";
import { getDb, sessionsTable, pluginRunsTable } from "../db";
import { detectProfile } from "../volatility";

const router = Router();

function getUploadDir(): string {
  return process.env["DESKTOP_UPLOAD_DIR"] ?? path.join(process.cwd(), "uploads");
}

function diskStorage() {
  return multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, getUploadDir()),
    filename: (_req, file, cb) => {
      const unique = Date.now() + "-" + Math.round(Math.random() * 1e9);
      cb(null, unique + path.extname(file.originalname));
    },
  });
}

const upload = multer({
  storage: diskStorage(),
  limits: { fileSize: 64 * 1024 * 1024 * 1024 },
});

const chunkUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

router.get("/sessions", (_req, res) => {
  const db = getDb();
  const sessions = db.select().from(sessionsTable).orderBy(desc(sessionsTable.createdAt)).all();
  res.json(sessions);
});

router.post("/sessions", (req, res) => {
  const { name } = req.body;
  if (!name || typeof name !== "string") {
    res.status(400).json({ error: "validation_error", message: "name is required" });
    return;
  }
  const db = getDb();
  const [session] = db
    .insert(sessionsTable)
    .values({ name, status: "created" })
    .returning()
    .all();
  res.status(201).json(session);
});

router.get("/sessions/:id", (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "invalid_params" });
    return;
  }
  const db = getDb();
  const [session] = db.select().from(sessionsTable).where(eq(sessionsTable.id, id)).all();
  if (!session) {
    res.status(404).json({ error: "not_found" });
    return;
  }
  res.json(session);
});

router.delete("/sessions/:id", (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "invalid_params" });
    return;
  }
  const db = getDb();
  const [session] = db.delete(sessionsTable).where(eq(sessionsTable.id, id)).returning().all();
  if (!session) {
    res.status(404).json({ error: "not_found" });
    return;
  }
  if (session.filePath && fs.existsSync(session.filePath)) {
    try {
      fs.unlinkSync(session.filePath);
    } catch {
    }
  }
  const chunkDir = path.join(getUploadDir(), `chunks_${id}`);
  if (fs.existsSync(chunkDir)) {
    fs.rmSync(chunkDir, { recursive: true, force: true });
  }
  res.sendStatus(204);
});

router.post("/sessions/:id/upload", upload.single("file"), async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "invalid_params" });
    return;
  }
  if (!req.file) {
    res.status(400).json({ error: "no_file" });
    return;
  }
  const db = getDb();
  const [session] = db.select().from(sessionsTable).where(eq(sessionsTable.id, id)).all();
  if (!session) {
    res.status(404).json({ error: "not_found" });
    return;
  }

  db.update(sessionsTable)
    .set({ fileName: req.file.originalname, filePath: req.file.path, status: "ready" })
    .where(eq(sessionsTable.id, id))
    .run();

  let detectedProfile: string | null = null;
  let profileSuggestions: string[] = [];
  let profileConfidence: string | null = null;
  try {
    const result = await detectProfile(req.file.path);
    detectedProfile = result.profile;
    profileSuggestions = result.suggestions;
    profileConfidence = result.confidence;
    if (result.profile) {
      db.update(sessionsTable)
        .set({ profile: result.profile })
        .where(eq(sessionsTable.id, id))
        .run();
    }
  } catch {}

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

router.post(
  "/sessions/:id/upload-chunk",
  chunkUpload.single("chunk"),
  async (req, res): Promise<void> => {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) {
      res.status(400).json({ error: "invalid_params" });
      return;
    }
    if (!req.file?.buffer) {
      res.status(400).json({ error: "no_chunk" });
      return;
    }

    const chunkIndex = parseInt(req.body.chunkIndex ?? "0", 10);
    const totalChunks = parseInt(req.body.totalChunks ?? "1", 10);

    const chunkDir = path.join(getUploadDir(), `chunks_${id}`);
    if (!fs.existsSync(chunkDir)) {
      fs.mkdirSync(chunkDir, { recursive: true });
    }
    fs.writeFileSync(path.join(chunkDir, `chunk_${chunkIndex}`), req.file.buffer);
    res.json({ received: chunkIndex, totalChunks });
  },
);

router.post("/sessions/:id/upload-finalize", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "invalid_params" });
    return;
  }

  const fileName = req.body.fileName ?? "memory.raw";
  const totalChunks = parseInt(req.body.totalChunks ?? "1", 10);
  const chunkDir = path.join(getUploadDir(), `chunks_${id}`);

  if (!fs.existsSync(chunkDir)) {
    res.status(400).json({ error: "no_chunks" });
    return;
  }

  const unique = Date.now() + "-" + Math.round(Math.random() * 1e9);
  const finalPath = path.join(getUploadDir(), unique + path.extname(fileName));
  const writeStream = fs.createWriteStream(finalPath);

  try {
    for (let i = 0; i < totalChunks; i++) {
      const chunkPath = path.join(chunkDir, `chunk_${i}`);
      if (!fs.existsSync(chunkPath)) {
        res.status(400).json({ error: "missing_chunk", message: `Missing chunk ${i}` });
        return;
      }
      writeStream.write(fs.readFileSync(chunkPath));
    }
    writeStream.end();
    await new Promise<void>((resolve, reject) => {
      writeStream.on("finish", resolve);
      writeStream.on("error", reject);
    });
    fs.rmSync(chunkDir, { recursive: true, force: true });
  } catch {
    res.status(500).json({ error: "assembly_failed" });
    return;
  }

  const fileStats = fs.statSync(finalPath);
  const db = getDb();

  db.update(sessionsTable)
    .set({ fileName, filePath: finalPath, status: "ready" })
    .where(eq(sessionsTable.id, id))
    .run();

  let detectedProfile: string | null = null;
  let profileSuggestions: string[] = [];
  let profileConfidence: string | null = null;
  try {
    const result = await detectProfile(finalPath);
    detectedProfile = result.profile;
    profileSuggestions = result.suggestions;
    profileConfidence = result.confidence;
    if (result.profile) {
      db.update(sessionsTable)
        .set({ profile: result.profile })
        .where(eq(sessionsTable.id, id))
        .run();
    }
  } catch {}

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
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "invalid_params" });
    return;
  }
  const db = getDb();
  const [session] = db.select().from(sessionsTable).where(eq(sessionsTable.id, id)).all();
  if (!session) {
    res.status(404).json({ error: "not_found" });
    return;
  }

  const filePath = session.filePath || "/demo/memory.dmp";
  const result = await detectProfile(filePath);

  if (result.profile) {
    db.update(sessionsTable)
      .set({ profile: result.profile })
      .where(eq(sessionsTable.id, id))
      .run();
  }
  res.json(result);
});

router.get("/sessions/:id/summary", (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "invalid_params" });
    return;
  }
  const db = getDb();
  const [session] = db.select().from(sessionsTable).where(eq(sessionsTable.id, id)).all();
  if (!session) {
    res.status(404).json({ error: "not_found" });
    return;
  }

  const runs = db
    .select()
    .from(pluginRunsTable)
    .where(eq(pluginRunsTable.sessionId, id))
    .all();

  const successfulRuns = runs.filter((r) => r.status === "success").length;
  const failedRuns = runs.filter((r) => r.status === "error").length;

  const pluginsByCategory: Record<string, number> = {};
  for (const run of runs) {
    pluginsByCategory[run.category] = (pluginsByCategory[run.category] || 0) + 1;
  }

  res.json({
    sessionId: id,
    totalRuns: runs.length,
    successfulRuns,
    failedRuns,
    pluginsByCategory,
    profile: session.profile,
  });
});

export default router;

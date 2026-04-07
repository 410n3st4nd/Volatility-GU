import express from "express";
import cors from "cors";
import path from "path";
import fs from "fs";
import { initDb } from "./db";
import { configureVolatilityPaths } from "./volatility";
import sessionsRouter from "./routes/sessions";
import pluginsRouter from "./routes/plugins";
import healthRouter from "./routes/health";

interface ServerOptions {
  port: number;
  uploadDir: string;
  dbPath: string;
  resourcesPath: string;
  isDev: boolean;
}

export async function startServer(opts: ServerOptions): Promise<void> {
  const { port, uploadDir, dbPath, resourcesPath, isDev } = opts;

  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }

  initDb(dbPath);

  const userDataPath = path.dirname(dbPath);
  configureVolatilityPaths({
    resourcesPath,
    userDataPath,
    isDev,
  });

  process.env["DESKTOP_UPLOAD_DIR"] = uploadDir;

  const app = express();

  app.use(cors({ origin: "*" }));
  app.use(express.json({ limit: "10mb" }));
  app.use(express.urlencoded({ extended: true, limit: "10mb" }));

  app.use("/api", healthRouter);
  app.use("/api", sessionsRouter);
  app.use("/api", pluginsRouter);

  app.get("/", (_req, res) => {
    res.json({ status: "ok", version: "1.0.0", mode: "desktop" });
  });

  await new Promise<void>((resolve) => {
    app.listen(port, "127.0.0.1", () => {
      resolve();
    });
  });
}

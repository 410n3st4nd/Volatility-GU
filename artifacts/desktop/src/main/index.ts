import { app, BrowserWindow, shell, ipcMain, dialog } from "electron";
import { join } from "path";
import { electronApp, optimizer, is } from "@electron-toolkit/utils";
import * as net from "net";
import { startServer } from "./server/index";

let serverPort: number | null = null;

function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address() as net.AddressInfo;
      srv.close(() => resolve(addr.port));
    });
    srv.on("error", reject);
  });
}

async function createWindow(): Promise<void> {
  const mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    autoHideMenuBar: true,
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    backgroundColor: "#09090b",
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false,
    },
    title: "VolatilityGUI — Memory Forensics",
  });

  mainWindow.on("ready-to-show", () => {
    mainWindow.show();
  });

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url);
    return { action: "deny" };
  });

  if (is.dev && process.env["ELECTRON_RENDERER_URL"]) {
    mainWindow.loadURL(process.env["ELECTRON_RENDERER_URL"]);
  } else {
    mainWindow.loadFile(join(__dirname, "../renderer/index.html"));
  }
}

app.whenReady().then(async () => {
  electronApp.setAppUserModelId("com.volatility.desktop");

  app.on("browser-window-created", (_, window) => {
    optimizer.watchWindowShortcuts(window);
  });

  ipcMain.handle("get-server-url", () => `http://127.0.0.1:${serverPort}`);

  ipcMain.handle("get-app-version", () => app.getVersion());

  ipcMain.handle("select-file", async () => {
    const result = await dialog.showOpenDialog({
      title: "Select Memory Image",
      filters: [
        {
          name: "Memory Images",
          extensions: ["dmp", "mem", "raw", "vmem", "img", "bin", "hiberfil", "pagefile", "crash"],
        },
        { name: "All Files", extensions: ["*"] },
      ],
      properties: ["openFile"],
    });
    return result.canceled ? null : result.filePaths[0];
  });

  ipcMain.handle("open-path", async (_event, filePath: string) => {
    shell.showItemInFolder(filePath);
  });

  try {
    serverPort = await findFreePort();
    const uploadDir = join(app.getPath("userData"), "uploads");
    const dbPath = join(app.getPath("userData"), "volatility.db");

    await startServer({
      port: serverPort,
      uploadDir,
      dbPath,
      resourcesPath: process.resourcesPath,
      isDev: is.dev,
    });

    console.log(`[Main] Embedded API server running on port ${serverPort}`);
  } catch (err) {
    console.error("[Main] Failed to start embedded server:", err);
  }

  await createWindow();

  app.on("activate", async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      await createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

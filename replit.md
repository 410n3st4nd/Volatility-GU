# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Full-stack Volatility2 Memory Forensics GUI.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)
- **Frontend**: React + Vite + Tailwind CSS + shadcn/ui + wouter
- **File upload**: multer

## Artifacts

- **volatility-gui** (`/`) — React+Vite frontend for Volatility2 GUI
- **api-server** (`/api`) — Express API server

## Key Features

- Drag-and-drop memory image upload (supports .mem, .dmp, .vmem, .raw, .bin)
- Profile auto-detection (imageinfo) — now synchronous on upload, no more "Profile not detected" error
- Toast notifications on upload success/failure (sonner)
- 174 plugins across 12 categories including Windows community plugins and Volatility 3
- One-click plugin execution with colorized terminal output
- Volatility 3 support: auto-detects OS, no profile needed (runs `vol` instead of `vol.py`)
- Plugin results organized by category (Processes, Network, Registry, Files, Memory, Malware, System, Linux, Mac, Windows community, Vol3, Misc)
- Timeline view for chronological event reconstruction
- Session management with forensic summaries
- Simulated realistic output when Volatility2/3 is not installed

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally
- `pnpm --filter @workspace/volatility-gui run dev` — run frontend locally

## Plugin Categories (174 total)

1. **Processes** (22) — pslist, pstree, psscan, cmdline, dlllist, handles, getsids, privs, envars, verinfo, procdump, memdump, ldrmodules, thrdscan, atoms, deskscan, clipboard, screenshot, etc.
2. **Network** (5) — connections, connscan, sockets, sockscan, netscan
3. **Registry** (12) — hivelist, hivedump, printkey, hashdump, lsadump, userassist, shellbags, shimcache, autoruns, cachedump, dumpregistry
4. **Files** (7) — filescan, dumpfiles, mftparser, mbrparser, iehistory, mutantscan, symlinkscan
5. **Memory** (8) — vaddump, vadinfo, vadwalk, memmap, pelist, impscan, yarascan, bioskbd
6. **Malware** (12) — malfind, apihooks, idt, gdt, modules, modscan, moddump, ssdt, driverirp, callbacks, svcscan, hollowfind
7. **System** (8) — imageinfo, kdbgscan, kpcrscan, driverscan, devicetree, crashinfo, hibinfo, vmwareinfo
8. **Linux** (16) — linux_pslist, linux_pstree, linux_bash, linux_netstat, linux_malfind, linux_netfilter, etc.
9. **Mac** (10) — mac_pslist, mac_pstree, mac_bash, mac_netstat, mac_malfind, etc.
10. **Windows Community** (16) — evtxlogs, winobj, rammap, check_parent_spoof, cobaltstrikeparser, richeaders, imgmalfind, ptemalfind, ptenum, multiyara, passwordmanagers, cryptoscan, openssh_sessionkeys, hyperv
11. **Vol3** (53) — windows.pslist, windows.malfind, windows.netscan, windows.hashdump, windows.svcscan, linux.pslist, mac.pslist, etc. (Volatility 3 — no profile needed)
12. **Misc** (5) — strings, volshell, timeliner, patcher, multiscan

## DB Schema

Tables: `sessions`, `plugin_runs`, `timeline_events` in PostgreSQL

## Volatility Integration

- When `vol.py` is in PATH, real Volatility2 is executed
- When not available, realistic simulated output is returned for demo/testing
- Timeline events are automatically extracted from plugin output

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.

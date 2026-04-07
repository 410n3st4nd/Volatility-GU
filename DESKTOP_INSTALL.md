# Volatility Desktop – Installation & Usage Guide

A standalone desktop application providing a unified, analyst-grade interface for **Volatility 2** and **Volatility 3** memory forensics frameworks.  No web server, no cloud, no PostgreSQL required — everything runs locally.

---

## System Requirements

| Component | Minimum | Recommended |
|-----------|---------|-------------|
| OS | Windows 10, macOS 11, Ubuntu 20.04 | Windows 11 / macOS 13 / Ubuntu 22.04 |
| RAM | 4 GB | 8 GB+ |
| Disk | 2 GB free | 10 GB+ (for memory images & symbol packs) |
| Python | 3.8+ | 3.11+ |
| Git | Optional | Required (for Volatility 2 support) |

> **Note:** Python must be installed separately. The app ships without a bundled Python interpreter so it works on all architectures (x64, ARM64).

---

## Quick Start

### Step 1 — Install the App

**Windows:**
1. Download `Volatility-Desktop-Setup-x.x.x.exe`
2. Run the installer, follow the wizard
3. Launch **Volatility Desktop** from the Start menu

**macOS:**
1. Download `Volatility-Desktop-x.x.x.dmg`
2. Open the DMG, drag the app to **Applications**
3. On first launch: right-click → Open (to bypass Gatekeeper)

**Linux (AppImage):**
```bash
chmod +x Volatility-Desktop-x.x.x.AppImage
./Volatility-Desktop-x.x.x.AppImage
```

**Linux (deb):**
```bash
sudo dpkg -i volatility-desktop_x.x.x_amd64.deb
volatility-desktop
```

---

### Step 2 — Install Python & Volatility Frameworks

The app includes a setup script that creates a Python virtual environment with both Volatility 2 and Volatility 3 installed automatically.

**Prerequisites:**
- Python 3.8+: [python.org/downloads](https://www.python.org/downloads/)
- Git (optional, for Volatility 2): [git-scm.com](https://git-scm.com/)

**macOS / Linux:**
```bash
# The setup script is included with the app
# Find it at one of these locations:
#   macOS:  /Applications/Volatility Desktop.app/Contents/Resources/scripts/setup_volatility.sh
#   Linux:  /opt/volatility-desktop/resources/scripts/setup_volatility.sh

chmod +x setup_volatility.sh
./setup_volatility.sh
```

**Windows:**
```
# Find setup_volatility.bat in the installation directory (e.g. C:\Program Files\Volatility Desktop\resources\scripts\)
# Double-click setup_volatility.bat to run it
```

The script will:
1. Create a Python virtual environment in your app data directory
2. Install Volatility 3 (`pip install volatility3`)
3. Clone Volatility 2 from GitHub (if git is available)
4. Install Volatility 2 Python dependencies
5. Create a `symbols/` directory for symbol packs

---

### Step 3 — Download Symbol Packs

Symbol packs are required to analyze most real-world memory images.

1. Visit: https://downloads.volatilityfoundation.org/volatility3/symbols/
2. Download the packs for your target OS:
   - `windows.zip` — Windows profiles
   - `mac.zip` — macOS profiles
   - `linux.zip` — Linux profiles
3. Place the `.zip` files (do **not** extract) in the symbols directory:
   - **Windows:** `%APPDATA%\VolatilityDesktop\symbols\`
   - **macOS:** `~/Library/Application Support/VolatilityDesktop/symbols/`
   - **Linux:** `~/.config/VolatilityDesktop/symbols/`

---

## Using the Application

### Loading a Memory Image

1. Open the app and click **New Session** (or the "+" button)
2. Name your session (e.g. "Windows 10 Incident 2024-01")
3. Drag and drop your memory image file (`.raw`, `.vmem`, `.mem`, `.dmp`, `.img`)
   - Large files (>4 GB) are uploaded in chunks automatically
4. Click **Detect Profile** to auto-detect the OS profile
   - Volatility 2: identifies imageinfo profile (e.g. `Win10x64_19041`)
   - Volatility 3: uses built-in symbol matching

### Running Plugins

#### Using the Plugin Dictionary (Recommended)
1. Select a plugin from the left panel (grouped by category)
2. Review the description and common use cases
3. Set any plugin arguments in the **Args** field (optional)
4. Click **Run Plugin**
5. Results appear in the output panel with syntax highlighting

#### Using the Command Editor
1. Toggle **Command Editor** to write raw Volatility commands
2. Useful for advanced workflows, chaining, or custom arguments

### Plugin Categories

| Category | Example Plugins |
|----------|----------------|
| **Processes** | pslist, pstree, psscan, cmdline, dlllist |
| **Network** | netscan, netstat, connections, sockets |
| **Memory** | malfind, vadinfo, vaddump, memmap |
| **Registry** | hivelist, printkey, userassist |
| **Files** | filescan, dumpfiles, mftparser |
| **Artifacts** | shimcache, prefetch, ldrmodules |
| **Kernel** | modules, driverscan, ssdt, callbacks |
| **Linux** | linux.pslist, linux.bash, linux.netstat |
| **macOS** | mac.pslist, mac.netstat, mac.bash |

### Timeline View

Switch to the **Timeline** tab to see all analysis events across plugins in chronological order. Use the filter buttons to focus on specific event types (network, process, file, suspicious).

---

## Advanced Configuration

### Custom Volatility Path

If you installed Volatility manually (not using the setup script), the app will search for Volatility in this order:

1. Virtual environment at `<userData>/venv/` (created by the setup script)
2. System PATH (`vol`, `vol.py`, `volatility`, `volatility.py`)
3. Demo mode (pre-populated sample data, no real analysis)

You can verify which mode is active via the status indicator in the app toolbar.

### Environment Details

| Path | Purpose |
|------|---------|
| `<userData>/venv/` | Python virtual environment |
| `<userData>/venv/bin/vol` | Volatility 3 executable |
| `<userData>/venv/bin/vol.py` | Volatility 2 launcher |
| `<userData>/volatility2/` | Volatility 2 source |
| `<userData>/symbols/` | Symbol pack ZIP files |
| `<userData>/uploads/` | Uploaded memory images |
| `<userData>/app.db` | SQLite session database |

**userData locations:**
- Windows: `%APPDATA%\VolatilityDesktop\`
- macOS: `~/Library/Application Support/VolatilityDesktop/`
- Linux: `~/.config/VolatilityDesktop/`

---

## Building from Source

### Prerequisites

- Node.js 20+
- pnpm 10+
- Python 3.8+
- Git

### Build Steps

```bash
# Clone the repository
git clone <repo-url>
cd <repo-directory>

# Install all workspace dependencies
pnpm install

# Build the desktop app
cd artifacts/desktop
pnpm build

# Package for distribution (current platform)
pnpm dist

# Package for specific platforms
pnpm dist:win    # Windows NSIS installer + portable
pnpm dist:mac    # macOS DMG
pnpm dist:linux  # Linux AppImage + deb
```

Packaged distributables appear in `artifacts/desktop/dist/`.

---

## Troubleshooting

### "Demo mode" shown — no real analysis
**Cause:** Volatility was not found on PATH or in the venv.  
**Fix:** Run the setup script (`setup_volatility.sh` / `setup_volatility.bat`).

### Profile detection fails
**Cause:** Volatility 2 requires Python 2.7 for full profile support.  
**Fix:** Install Python 2.7, then re-run the setup script. Alternatively, manually set the profile in the session settings.

### Symbol pack errors
**Cause:** Symbol ZIP files missing or placed in wrong directory.  
**Fix:** Download from the Volatility Foundation and place `.zip` files (unextracted) in the symbols directory.

### Large image upload hangs
**Cause:** Very large files (>16 GB) may hit memory limits.  
**Fix:** Ensure at least 2× the image size in free RAM. The app uses chunked upload internally.

### App won't open on macOS
**Cause:** Gatekeeper blocking unsigned app.  
**Fix:** Right-click the app → Open → Open anyway. Or: `xattr -cr "/Applications/Volatility Desktop.app"`

### App won't open on Linux (AppImage)
**Fix:** Ensure FUSE is installed: `sudo apt-get install libfuse2`

---

## License

This desktop application is open source. Volatility 2 and Volatility 3 are developed by the Volatility Foundation and distributed under their respective licenses.

- Volatility 3: [https://github.com/volatilityfoundation/volatility3](https://github.com/volatilityfoundation/volatility3) (GPL-2.0)
- Volatility 2: [https://github.com/volatilityfoundation/volatility](https://github.com/volatilityfoundation/volatility) (GPL-2.0)

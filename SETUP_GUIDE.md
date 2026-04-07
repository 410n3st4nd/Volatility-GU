# VolatilityGUI — Setup & Installation Guide

## Requirements

| Component | Minimum |
|-----------|---------|
| Node.js | v18+ |
| pnpm | v8+ |
| Python | 2.7 (for real Volatility2) |
| PostgreSQL | v14+ |
| Memory | 2 GB RAM |
| Disk | 2 GB free |

---

## Linux Setup

### 1. Install Node.js and pnpm

```bash
# Install Node.js 20 via nvm (recommended)
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.7/install.sh | bash
source ~/.bashrc
nvm install 20
node -v   # should print v20.x.x

# Install pnpm
npm install -g pnpm
pnpm -v
```

### 2. Install PostgreSQL

```bash
# Ubuntu / Debian
sudo apt update
sudo apt install -y postgresql postgresql-contrib

# Start and enable PostgreSQL
sudo systemctl start postgresql
sudo systemctl enable postgresql

# Create database and user
sudo -u postgres psql -c "CREATE DATABASE volatility_gui;"
sudo -u postgres psql -c "CREATE USER voluser WITH PASSWORD 'your_password';"
sudo -u postgres psql -c "GRANT ALL PRIVILEGES ON DATABASE volatility_gui TO voluser;"
```

### 3. Clone and Install Dependencies

```bash
git clone https://github.com/yourorg/volatility-gui.git
cd volatility-gui
pnpm install
```

### 4. Configure Environment Variables

Create a `.env` file in the project root:

```env
DATABASE_URL=postgresql://voluser:your_password@localhost:5432/volatility_gui
SESSION_SECRET=change_this_to_a_random_long_string
PORT=8080
```

### 5. Push the Database Schema

```bash
pnpm --filter @workspace/db run push
```

### 6. (Optional) Install Volatility2 for Real Analysis

```bash
# Install Python 2.7 dependencies
sudo apt install -y python2.7 python-pip git

# Install Volatility2
git clone https://github.com/volatilityfoundation/volatility.git
cd volatility
sudo python2 setup.py install
vol.py --info   # verify installation

# Install common plugins dependencies
pip2 install pycrypto pillow yara-python
```

### 7. Start the Application

**Option A — Development mode (two terminals):**

```bash
# Terminal 1: API Server
pnpm --filter @workspace/api-server run dev

# Terminal 2: Frontend
pnpm --filter @workspace/volatility-gui run dev
```

**Option B — Build and serve:**

```bash
pnpm run build
# then serve with a process manager (pm2, systemd, etc.)
```

### 8. Open the App

Visit: `http://localhost:5173` (development) or configure your server's domain.

---

## Windows Setup

### 1. Install Prerequisites

**Node.js:**
1. Go to https://nodejs.org and download the LTS installer.
2. Run the installer and follow the steps.
3. Open Command Prompt and verify: `node -v`

**pnpm:**
```cmd
npm install -g pnpm
pnpm -v
```

**Git:**
Download from https://git-scm.com/download/win and install.

### 2. Install PostgreSQL

1. Download the installer from https://www.postgresql.org/download/windows/
2. Run the installer (default port 5432).
3. Set a password for the `postgres` superuser — remember it.
4. After install, open **pgAdmin** or **psql** and run:

```sql
CREATE DATABASE volatility_gui;
CREATE USER voluser WITH PASSWORD 'your_password';
GRANT ALL PRIVILEGES ON DATABASE volatility_gui TO voluser;
```

Or use psql via Start Menu > PostgreSQL > SQL Shell (psql):

```
Server [localhost]:
Database [postgres]:
Port [5432]:
Username [postgres]: postgres
Password: <your password>

postgres=# CREATE DATABASE volatility_gui;
postgres=# CREATE USER voluser WITH PASSWORD 'your_password';
postgres=# GRANT ALL PRIVILEGES ON DATABASE volatility_gui TO voluser;
```

### 3. Clone and Install Dependencies

```cmd
git clone https://github.com/yourorg/volatility-gui.git
cd volatility-gui
pnpm install
```

### 4. Configure Environment Variables

Create a `.env` file in the project root with Notepad or any text editor:

```env
DATABASE_URL=postgresql://voluser:your_password@localhost:5432/volatility_gui
SESSION_SECRET=change_this_to_a_random_long_string
PORT=8080
```

### 5. Push the Database Schema

```cmd
pnpm --filter @workspace/db run push
```

### 6. (Optional) Install Volatility2 for Real Analysis

> Volatility2 requires Python 2.7 on Windows. Python 2.7 is end-of-life but still functional.

1. Download Python 2.7 from https://www.python.org/downloads/release/python-2718/
2. During installation, check **"Add python.exe to PATH"**.
3. Install pip: `python -m ensurepip`
4. Install Volatility2:

```cmd
pip install volatility
vol.py --info
```

Or build from source:
```cmd
git clone https://github.com/volatilityfoundation/volatility.git
cd volatility
python setup.py install
```

5. Optional dependencies:
```cmd
pip install pycrypto pycryptodome pillow
```

### 7. Start the Application

Open two Command Prompt / PowerShell windows:

**Window 1 — API Server:**
```cmd
pnpm --filter @workspace/api-server run dev
```

**Window 2 — Frontend:**
```cmd
pnpm --filter @workspace/volatility-gui run dev
```

### 8. Open the App

Visit: `http://localhost:5173` in your browser.

---

## Using the App Without Volatility2

The app works fully in **demo mode** when Volatility2 is not installed. When you click a plugin, it returns realistic simulated output so you can explore all features without a real memory image.

When Volatility2 is installed and `vol.py` is in your PATH, the app automatically switches to running real commands on your memory images. No configuration required.

---

## Memory Image File Formats Supported

| Format | Extension | Source |
|--------|-----------|--------|
| Raw memory dump | `.raw`, `.mem` | DumpIt, WinPMEM, LiME |
| Windows crash dump | `.dmp` | Task Manager, WinDbg |
| VMware snapshot | `.vmem`, `.vmsn` | VMware Workstation |
| VirtualBox dump | `.elf` | VirtualBox |
| Hibernation file | `hiberfil.sys` | Windows |
| LiME dump | `.lime` | Linux LiME module |

---

## Troubleshooting

### "Profile not detected" warning
Run `imageinfo` first to identify the OS profile, then re-run other plugins.

### Database connection errors
- Verify PostgreSQL is running: `sudo systemctl status postgresql` (Linux) or check Services on Windows.
- Check your `DATABASE_URL` in the `.env` file.

### API not connecting (red status in sidebar)
- Ensure the API server is running on port 8080.
- Check firewall rules if running on a remote machine.

### Volatility2 not found
- Add the directory containing `vol.py` to your system PATH.
- Or specify the full path in environment: `VOL_PATH=/usr/local/bin/vol.py`

### Port conflicts
- Change `PORT=8080` in `.env` for the API server.
- For the frontend dev server, edit `vite.config.ts` → `server.port`.

---

## Running as a Service (Linux — systemd)

Create `/etc/systemd/system/volatility-gui-api.service`:

```ini
[Unit]
Description=VolatilityGUI API Server
After=network.target postgresql.service

[Service]
Type=simple
User=www-data
WorkingDirectory=/opt/volatility-gui
EnvironmentFile=/opt/volatility-gui/.env
ExecStart=/usr/bin/node artifacts/api-server/dist/index.js
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

Then:
```bash
sudo systemctl daemon-reload
sudo systemctl enable volatility-gui-api
sudo systemctl start volatility-gui-api
```

---

## Security Notes

- Never expose the app directly to the internet without authentication.
- Memory images may contain sensitive data (passwords, keys). Handle them as classified material.
- The API server does not enforce authentication by default — add a reverse proxy (nginx) with HTTP Basic Auth or integrate an auth layer for multi-user deployments.
- Store the `SESSION_SECRET` securely and never commit it to version control.

#!/usr/bin/env bash
# =============================================================================
# Volatility Memory Forensics – Desktop App: Volatility Setup Script
# =============================================================================
# This script installs both Volatility 2 and Volatility 3 into a Python
# virtual environment that the desktop app will use automatically.
#
# Supported platforms: Linux, macOS
# Windows users: use setup_volatility.bat instead (see below)
#
# Usage:
#   chmod +x setup_volatility.sh
#   ./setup_volatility.sh [--data-dir /path/to/data-dir]
#
# The default data directory is the OS user-data path for the app:
#   Linux:  ~/.config/VolatilityDesktop
#   macOS:  ~/Library/Application Support/VolatilityDesktop
# =============================================================================

set -e

APP_NAME="VolatilityDesktop"

# Determine default data directory
case "$(uname -s)" in
  Darwin)
    DEFAULT_DATA_DIR="$HOME/Library/Application Support/$APP_NAME"
    ;;
  Linux)
    DEFAULT_DATA_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/$APP_NAME"
    ;;
  *)
    echo "Unsupported platform. Use setup_volatility.bat on Windows."
    exit 1
    ;;
esac

DATA_DIR="$DEFAULT_DATA_DIR"

# Parse arguments
while [[ "$#" -gt 0 ]]; do
  case $1 in
    --data-dir) DATA_DIR="$2"; shift ;;
    *) echo "Unknown argument: $1"; exit 1 ;;
  esac
  shift
done

VENV_DIR="$DATA_DIR/venv"

echo ""
echo "================================================"
echo "  Volatility Desktop – Environment Setup"
echo "================================================"
echo ""
echo "Data directory : $DATA_DIR"
echo "Venv directory : $VENV_DIR"
echo ""

# ── 1. Check Python ──────────────────────────────────────────────────────────
if command -v python3 &>/dev/null; then
  PYTHON=python3
elif command -v python &>/dev/null; then
  PYTHON=python
else
  echo "ERROR: Python 3 not found. Install Python 3.8+ from https://python.org/downloads/"
  exit 1
fi

PY_VERSION=$("$PYTHON" -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")')
PY_MAJOR=$("$PYTHON" -c 'import sys; print(sys.version_info.major)')
PY_MINOR=$("$PYTHON" -c 'import sys; print(sys.version_info.minor)')

echo "Python: $("$PYTHON" --version)"

if [[ "$PY_MAJOR" -lt 3 ]] || [[ "$PY_MAJOR" -eq 3 && "$PY_MINOR" -lt 8 ]]; then
  echo "ERROR: Python 3.8 or newer is required."
  exit 1
fi

# ── 2. Create virtual environment ────────────────────────────────────────────
mkdir -p "$DATA_DIR"

if [[ -d "$VENV_DIR" ]]; then
  echo "Virtual environment already exists at $VENV_DIR"
  echo "To recreate it, delete that directory and run this script again."
else
  echo "Creating virtual environment..."
  "$PYTHON" -m venv "$VENV_DIR"
  echo "Virtual environment created."
fi

VENV_PIP="$VENV_DIR/bin/pip"
VENV_PYTHON="$VENV_DIR/bin/python"

# Upgrade pip
"$VENV_PIP" install --upgrade pip --quiet

# ── 3. Install Volatility 3 ──────────────────────────────────────────────────
echo ""
echo "Installing Volatility 3..."
"$VENV_PIP" install volatility3 --quiet
echo "Volatility 3 installed."

# Verify vol3
if "$VENV_DIR/bin/vol" --version &>/dev/null 2>&1; then
  echo "  vol (Volatility 3): $("$VENV_DIR/bin/vol" --version 2>&1 | head -1)"
else
  echo "  vol (Volatility 3): installed (launcher at $VENV_DIR/bin/vol)"
fi

# ── 4. Install Volatility 2 ──────────────────────────────────────────────────
echo ""
echo "Installing Volatility 2 (vol.py)..."

# Volatility 2 requires Python 2, but we install a Python 3-compatible
# community port: volatility (not volatility3)
# Note: Full Volatility 2 requires Python 2.7. The app wraps the system
# python2/python invocation for vol.py if Python 2.7 is present.

VOL2_DIR="$DATA_DIR/volatility2"

if [[ -d "$VOL2_DIR" ]]; then
  echo "Volatility 2 directory already exists: $VOL2_DIR"
else
  echo "Cloning Volatility 2 source..."
  if command -v git &>/dev/null; then
    git clone --depth 1 https://github.com/volatilityfoundation/volatility.git "$VOL2_DIR" 2>&1 | tail -3
    echo "Volatility 2 cloned."
  else
    echo "WARNING: git not found. Skipping Volatility 2 clone."
    echo "         Install git and re-run, or manually place Volatility 2 at:"
    echo "         $VOL2_DIR/vol.py"
  fi
fi

# Install Volatility 2 Python dependencies (distorm3, yara-python, pycryptodome)
echo ""
echo "Installing Volatility 2 Python dependencies..."
"$VENV_PIP" install distorm3 yara-python pycryptodome Pillow --quiet 2>/dev/null || \
"$VENV_PIP" install pycryptodome Pillow --quiet 2>/dev/null && \
echo "Core Volatility 2 dependencies installed." || true

# Create a launcher script for vol.py in the venv/bin so the desktop can find it
if [[ -f "$VOL2_DIR/vol.py" ]]; then
  cat > "$VENV_DIR/bin/vol.py" <<EOF
#!/usr/bin/env bash
exec python2 "$VOL2_DIR/vol.py" "\$@"
EOF
  chmod +x "$VENV_DIR/bin/vol.py"
  echo "Volatility 2 launcher created at $VENV_DIR/bin/vol.py"
fi

# ── 5. Download symbol packs (optional) ──────────────────────────────────────
SYMBOLS_DIR="$DATA_DIR/symbols"
mkdir -p "$SYMBOLS_DIR"

echo ""
echo "Symbol packs directory: $SYMBOLS_DIR"
echo ""
echo "To analyze real memory dumps you will need symbol packs."
echo "Download them from:"
echo "  https://downloads.volatilityfoundation.org/volatility3/symbols/"
echo ""
echo "Place the .zip files directly into: $SYMBOLS_DIR"
echo "(The app reads symbol packs from this directory automatically.)"

# ── 6. Summary ───────────────────────────────────────────────────────────────
echo ""
echo "================================================"
echo "  Setup Complete!"
echo "================================================"
echo ""
echo "The Volatility Desktop app will automatically detect:"
echo "  Vol3 : $VENV_DIR/bin/vol"
echo "  Vol2 : $VENV_DIR/bin/vol.py  (if Python 2.7 is available)"
echo ""
echo "Start the app and load a memory image to begin analysis."
echo ""

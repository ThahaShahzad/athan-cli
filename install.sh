#!/usr/bin/env bash
#
# install.sh — install the athan CLI.
#
# Usage (curl-pipe-able):
#   curl -fsSL https://raw.githubusercontent.com/ThahaShahzad/athan-cli/main/install.sh | bash
#
# Installs the repo into ~/.local/share/athan-cli and links the `athan`
# bin into ~/.local/bin. Idempotent: re-running updates in place.

set -euo pipefail

REPO="ThahaShahzad/athan-cli"
INSTALL_DIR="${ATHAN_INSTALL_DIR:-$HOME/.local/share/athan-cli}"
BIN_DIR="${ATHAN_BIN_DIR:-$HOME/.local/bin}"

info()  { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
err()   { printf '\033[1;31mError:\033[0m %s\n' "$*" >&2; exit 1; }

# --- platform check ---

OS="$(uname -s)"
case "$OS" in
  Linux|Darwin) ;;
  *) err "Unsupported OS: $OS. This installer supports Linux and macOS. On Windows, clone the repo and run 'npm install && npm link' manually." ;;
esac

# --- node >= 18 check ---

command -v node >/dev/null 2>&1 || err "node is not installed. Install Node.js >= 18 first (https://nodejs.org)."
command -v npm  >/dev/null 2>&1 || err "npm is not installed. Install Node.js >= 18 first (https://nodejs.org)."

NODE_MAJOR="$(node -p 'Number(process.versions.node.split(".")[0])' 2>/dev/null || echo 0)"
if [ "$NODE_MAJOR" -lt 18 ]; then
  err "Node.js >= 18 is required (found $(node --version)). Please upgrade: https://nodejs.org"
fi
info "Node.js $(node --version) detected on $OS"

# --- fetch / update the repo ---

if [ -d "$INSTALL_DIR/.git" ]; then
  info "Updating existing checkout in $INSTALL_DIR"
  git -C "$INSTALL_DIR" pull --ff-only || err "git pull failed in $INSTALL_DIR. Remove the directory and re-run to reinstall fresh."
else
  [ -e "$INSTALL_DIR" ] && rm -rf "$INSTALL_DIR"
  mkdir -p "$(dirname "$INSTALL_DIR")"
  if command -v git >/dev/null 2>&1; then
    info "Cloning https://github.com/$REPO.git"
    git clone --depth 1 "https://github.com/$REPO.git" "$INSTALL_DIR"
  else
    info "git not found; downloading tarball"
    command -v curl >/dev/null 2>&1 || err "Neither git nor curl is available. Install one of them and re-run."
    TMP_TARBALL="$(mktemp)"
    trap 'rm -f "$TMP_TARBALL"' EXIT
    if curl -fsSL "https://codeload.github.com/$REPO/tar.gz/refs/heads/main" -o "$TMP_TARBALL" 2>/dev/null; then
      BRANCH="main"
    elif curl -fsSL "https://codeload.github.com/$REPO/tar.gz/refs/heads/master" -o "$TMP_TARBALL"; then
      BRANCH="master"
    else
      err "Could not download https://github.com/$REPO (tried main and master branches). Is the repo public?"
    fi
    TMP_EXTRACT="$(mktemp -d)"
    trap 'rm -f "$TMP_TARBALL"; rm -rf "$TMP_EXTRACT"' EXIT
    tar -xzf "$TMP_TARBALL" -C "$TMP_EXTRACT"
    mv "$TMP_EXTRACT/$(basename "$REPO")-$BRANCH" "$INSTALL_DIR"
    rm -rf "$TMP_EXTRACT" "$TMP_TARBALL"
    trap - EXIT
  fi
fi

# --- install dependencies ---

info "Installing dependencies"
npm --prefix "$INSTALL_DIR" install --omit=dev

# --- link the bin ---

mkdir -p "$BIN_DIR"
chmod +x "$INSTALL_DIR/src/cli.js"
ln -sf "$INSTALL_DIR/src/cli.js" "$BIN_DIR/athan"
info "Linked $BIN_DIR/athan -> $INSTALL_DIR/src/cli.js"

case ":$PATH:" in
  *":$BIN_DIR:"*) ;;
  *) printf '\033[1;33mNote:\033[0m %s is not on your PATH. Add it, e.g.:\n  export PATH="%s:$PATH"\n' "$BIN_DIR" "$BIN_DIR" ;;
esac

cat <<EOF

Done. Next steps:

  athan                     configure your location and open the dashboard
  athan autostart enable    play the athan automatically at prayer times
EOF

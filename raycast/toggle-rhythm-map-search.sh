#!/bin/bash

# Required parameters:
# @raycast.schemaVersion 1
# @raycast.title Toggle Rhythm Map Search
# @raycast.mode silent

# Optional parameters:
# @raycast.icon 🎹
# @raycast.packageName Rhythm Map Search
# @raycast.description Expand or collapse the Rhythm Map Search widget

# Prefers the installed app (via its URL scheme); falls back to the dev-mode
# setup that scripts/start-app.sh launches. Either way, a running instance
# receives the toggle and a stopped one starts up already expanded.

if [ -d "/Applications/Rhythm Map Search.app" ]; then
  open "rhythmmapsearch://toggle"
  exit 0
fi

# Raycast runs scripts with a minimal PATH that doesn't include Node.
export PATH="$HOME/.hermes/node/bin:$PATH"

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$PROJECT_DIR"

if pgrep -f "rhythm-map-search.*Electron.app/Contents/MacOS/Electron" >/dev/null 2>&1; then
  # Second instance: forwards --toggle to the running one, then exits.
  env -u ELECTRON_RUN_AS_NODE ./node_modules/.bin/electron . --toggle >/dev/null 2>&1
else
  nohup ./scripts/start-app.sh --toggle >/dev/null 2>&1 &
  disown
fi

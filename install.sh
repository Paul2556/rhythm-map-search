#!/bin/sh
# Installs (or updates) Rhythm Map Search on macOS (Apple Silicon) or Linux:
#
#   curl -fsSL https://raw.githubusercontent.com/Paul2556/rhythm-map-search/main/install.sh | sh
#
# Downloading with curl rather than a browser means macOS never quarantines the
# app, so there's no "unidentified developer" prompt to click through.
set -eu

BASE="https://github.com/Paul2556/rhythm-map-search/releases/latest/download"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

case "$(uname -s)" in
  Darwin)
    if [ "$(uname -m)" != "arm64" ]; then
      echo "Sorry, only Apple Silicon Macs are supported right now." >&2
      exit 1
    fi
    DEST="/Applications"
    [ -w "$DEST" ] || DEST="$HOME/Applications"
    mkdir -p "$DEST"

    echo "Downloading Rhythm Map Search..."
    curl -fL --progress-bar "$BASE/RhythmMapSearch-mac-arm64.zip" -o "$TMP/app.zip"
    ditto -x -k "$TMP/app.zip" "$TMP"

    pkill -x "Rhythm Map Search" 2>/dev/null || true
    rm -rf "$DEST/Rhythm Map Search.app"
    mv "$TMP/Rhythm Map Search.app" "$DEST/"
    xattr -dr com.apple.quarantine "$DEST/Rhythm Map Search.app" 2>/dev/null || true

    open "$DEST/Rhythm Map Search.app"
    echo "Done! Rhythm Map Search is open in the bottom-left corner of your screen."
    ;;
  Linux)
    BIN="$HOME/.local/bin"
    APP="$BIN/RhythmMapSearch.AppImage"
    mkdir -p "$BIN" "$HOME/.local/share/applications"

    echo "Downloading Rhythm Map Search..."
    curl -fL --progress-bar "$BASE/RhythmMapSearch.AppImage" -o "$TMP/RhythmMapSearch.AppImage"
    chmod +x "$TMP/RhythmMapSearch.AppImage"
    pkill -f "$APP" 2>/dev/null || true
    mv "$TMP/RhythmMapSearch.AppImage" "$APP"

    cat > "$HOME/.local/share/applications/rhythm-map-search.desktop" <<DESKTOP
[Desktop Entry]
Name=Rhythm Map Search
Exec="$APP" %U
Type=Application
Categories=Game;
MimeType=x-scheme-handler/rhythmmapsearch;
DESKTOP

    nohup "$APP" >/dev/null 2>&1 &
    echo "Done! Rhythm Map Search is open in the bottom-left corner of your screen."
    echo "It updates itself; find it in your app launcher as \"Rhythm Map Search\"."
    ;;
  *)
    echo "On Windows, run this in PowerShell instead:" >&2
    echo "  irm https://raw.githubusercontent.com/Paul2556/rhythm-map-search/main/install.ps1 | iex" >&2
    exit 1
    ;;
esac

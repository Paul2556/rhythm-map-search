# Raycast

`toggle-rhythm-map-search.sh` is a [Raycast script command](https://github.com/raycast/script-commands) that expands the widget to the mini view (or collapses it if it's already open). If the app isn't running, it starts it already expanded.

To install: Raycast Settings → Extensions → **+** → Add Script Directory → pick this `raycast/` folder. Then search "Toggle Rhythm Map Search", and optionally give it a hotkey or alias from the same Extensions pane.

## Without the script

The installed app registers a `rhythmmapsearch://toggle` URL, so a Raycast **Quicklink** pointing at that URL works too. That's packaged builds only. In dev (`nub run dev:electron` or `scripts/start-app.sh`), use the script, or run `./node_modules/.bin/electron . --toggle` from the repo root.

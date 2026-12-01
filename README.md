# Rhythm Map Search

A little desktop widget for 4-key (4K) mania: search osu! and Quaver mapsets from one place, browse maps you've already downloaded in Quaver, and play a practice mode with real charts and audio. It lives as a small floating icon docked in the corner of your screen — hover it to expand.

## Install

**Windows**: open PowerShell (Start menu, type "PowerShell") and paste:

```powershell
irm https://raw.githubusercontent.com/Paul2556/rhythm-map-search/main/install.ps1 | iex
```

**macOS (Apple Silicon) / Linux**: open Terminal and paste:

```sh
curl -fsSL https://raw.githubusercontent.com/Paul2556/rhythm-map-search/main/install.sh | sh
```

That's it. The widget pops open in the bottom-left corner of your screen. After that it sits there as a small icon; hover it to expand. No admin rights needed, and the one-liners skip the Windows SmartScreen and macOS "unidentified developer" prompts you'd get from a browser download.

- It starts automatically when you log in (Windows/macOS). Turn that off from the tray icon's right-click menu.
- Windows and Linux builds update themselves in the background. On macOS, rerun the command above to update.
- If you have Quaver installed through Steam, your downloaded maps show up on the Maps page automatically.

Prefer clicking? Download directly: [Windows installer](https://github.com/Paul2556/rhythm-map-search/releases/latest/download/RhythmMapSearch-Setup.exe) · [macOS](https://github.com/Paul2556/rhythm-map-search/releases/latest/download/RhythmMapSearch-mac-arm64.dmg) · [Linux AppImage](https://github.com/Paul2556/rhythm-map-search/releases/latest/download/RhythmMapSearch.AppImage). The app isn't code-signed, so from a browser download Windows asks you to click **More info > Run anyway**, and macOS needs a right-click > **Open** the first time.

### osu! search setup

Quaver search works immediately with no setup. osu! search needs your own OAuth app, since that credential can't be safely bundled into a public app:

1. Create one at [osu.ppy.sh/home/account/edit#oauth](https://osu.ppy.sh/home/account/edit#oauth) (any callback URL works — only the `client_credentials` grant is used).
2. Open the app's Settings and paste the client ID/secret in under "osu! account".

Credentials are stored locally on your machine and only ever sent to osu!'s API.

## Development

Use `nub` (not `npm`) for installing dependencies and running scripts — see `AGENTS.md`.

```bash
nub install
nub run dev
```

Open [http://localhost:3000](http://localhost:3000) to see the search/maps/settings UI on its own. To run it as the actual floating desktop widget during development:

```bash
nub run dev:electron
```

This starts `next dev` on port 3001 and opens Electron against it, on any OS.

Without osu! credentials configured (via `.env.local`, copied from `.env.example`, or the in-app Settings), osu! search shows an error but Quaver results still work.

## Building an installer

```bash
nub run dist
```

This builds the production Next.js server, stages it for packaging, and runs `electron-builder` to produce an installer for your current OS in `dist/`. Pushing a `v*` tag (e.g. `git tag v0.1.0 && git push --tags`) runs the same thing on GitHub Actions for macOS, Windows, and Linux, and attaches the results to a GitHub Release automatically (see `.github/workflows/release.yml`).

## Troubleshooting

The installed app logs its startup sequence (bundled server path, port, load errors, tray icon load) to a file — if something doesn't launch right, that file has the details:

- **Windows**: `%APPDATA%\Rhythm Map Search\logs\main.log`
- **macOS**: `~/Library/Application Support/Rhythm Map Search/logs/main.log`
- **Linux**: `~/.config/Rhythm Map Search/logs/main.log`

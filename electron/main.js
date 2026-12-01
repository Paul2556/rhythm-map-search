const { app, BrowserWindow, screen, ipcMain, Menu, Tray, nativeImage } = require("electron");
const path = require("path");
const os = require("os");
const net = require("net");
const http = require("http");
const fs = require("fs");
const { fork, spawn, execFileSync } = require("child_process");
const { initLogger } = require("./logger");

const DEV_URL = process.env.ELECTRON_APP_URL || "http://localhost:3001";
let appUrl = DEV_URL;
let serverProcess = null;

const ICON_SIZE = 56;
const ICON_MARGIN = 16;
const MINI_WIDTH = 360;
const MINI_HEIGHT = 560;
const FULL_WIDTH = 900;
const FULL_HEIGHT = 680;

const HOVER_POLL_MS = 120;

// External triggers (Raycast, shell, etc.) reach the running app either as a
// second launch carrying TOGGLE_FLAG — forwarded to this instance via
// "second-instance" — or as a PROTOCOL://toggle URL. See raycast/README.md.
const PROTOCOL = "rhythmmapsearch";
const TOGGLE_FLAG = "--toggle";
const INITIAL_GRACE_MS = 1000;

// The page's localStorage (keybinds, library path, game settings) is keyed by
// origin, port included — so the bundled server needs the same port every
// launch or the user's settings vanish on restart. A random port is only the
// fallback for when something else already holds this one.
const PREFERRED_SERVER_PORT = 47823;

const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

let win;
let tray;
let currentState = "icon";
let hovering = true;
let hoverPollTimer = null;

function getIconBounds() {
  const { workArea } = screen.getPrimaryDisplay();
  return {
    x: workArea.x + ICON_MARGIN,
    y: workArea.y + workArea.height - ICON_MARGIN - ICON_SIZE,
    width: ICON_SIZE,
    height: ICON_SIZE,
  };
}

function getMiniBounds() {
  const { workArea } = screen.getPrimaryDisplay();
  return {
    x: workArea.x + ICON_MARGIN,
    y: workArea.y + workArea.height - ICON_MARGIN - MINI_HEIGHT,
    width: MINI_WIDTH,
    height: Math.min(MINI_HEIGHT, workArea.height - 40),
  };
}

function getFullBounds() {
  const { workArea } = screen.getPrimaryDisplay();
  const width = Math.min(FULL_WIDTH, workArea.width);
  const height = Math.min(FULL_HEIGHT, workArea.height - 40);
  return {
    x: workArea.x + Math.round((workArea.width - width) / 2),
    y: workArea.y + workArea.height - height,
    width,
    height,
  };
}

function tryListen(port) {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.on("error", reject);
    srv.listen(port, "127.0.0.1", () => {
      const { port: bound } = srv.address();
      srv.close(() => resolve(bound));
    });
  });
}

async function getServerPort() {
  try {
    return await tryListen(PREFERRED_SERVER_PORT);
  } catch (err) {
    console.warn(`Port ${PREFERRED_SERVER_PORT} unavailable (${err.code}); settings saved in the page won't carry over this session.`);
    return tryListen(0);
  }
}

function waitForServer(url, timeoutMs = 20_000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    (function poll() {
      http
        .get(url, (res) => {
          res.resume();
          resolve();
        })
        .on("error", () => {
          if (Date.now() - start > timeoutMs) reject(new Error(`Server at ${url} did not start in time`));
          else setTimeout(poll, 200);
        });
    })();
  });
}

// The production build (packaged app) has no `next dev` server to point at —
// it bundles a standalone Next.js server (see scripts/prepare-standalone.mjs)
// and runs it via Electron's embedded Node (ELECTRON_RUN_AS_NODE) on a free
// local port instead.
async function startProductionServer() {
  const port = await getServerPort();
  const serverPath = path.join(process.resourcesPath, "standalone", "server", "server.js");
  console.log(`Starting bundled server: serverPath=${serverPath} port=${port}`);

  serverProcess = fork(serverPath, [], {
    env: {
      ...process.env,
      PORT: String(port),
      HOSTNAME: "127.0.0.1",
      NODE_ENV: "production",
      RHYTHM_MAP_SEARCH_DATA_DIR: app.getPath("userData"),
      ELECTRON_RUN_AS_NODE: "1",
    },
    stdio: "pipe",
  });
  serverProcess.stdout?.on("data", (d) => console.log(`[server] ${d}`.trim()));
  serverProcess.stderr?.on("data", (d) => console.error(`[server] ${d}`.trim()));
  // fork() failing to spawn at all (e.g. a bad path or missing Node binary) only
  // surfaces via this event, not as a thrown exception — without a handler it's a
  // silent no-op and startProductionServer just hangs until waitForServer times out.
  serverProcess.on("error", (err) => console.error("Bundled server process failed to start:", err));
  serverProcess.on("exit", (code, signal) => {
    if (code !== 0 && code !== null) console.error(`Bundled server exited unexpectedly: code=${code} signal=${signal}`);
  });

  const url = `http://127.0.0.1:${port}`;
  await waitForServer(url);
  console.log(`Bundled server responding at ${url}`);
  return url;
}

// Dev-only: kills whatever `next dev` is serving DEV_URL and starts a fresh one,
// detached with the same log file scripts/start-app.sh uses, so it outlives
// this Electron process just like the one launched at login. Killing the
// listener alone isn't enough — `next dev` is a parent process that owns the
// actual next-server child, so its parent goes too.
function findDevServerPids(port) {
  return process.platform === "win32" ? findDevServerPidsWindows(port) : findDevServerPidsUnix(port);
}

function findDevServerPidsUnix(port) {
  let listeners;
  try {
    listeners = execFileSync("lsof", ["-t", `-iTCP:${port}`, "-sTCP:LISTEN"], { encoding: "utf8" });
  } catch {
    return []; // lsof exits non-zero when nothing is listening.
  }
  const pids = new Set();
  for (const pid of listeners.split("\n").map(Number).filter(Boolean)) {
    pids.add(pid);
    const ppid = Number(execFileSync("ps", ["-o", "ppid=", "-p", String(pid)], { encoding: "utf8" }).trim());
    const parentCommand = execFileSync("ps", ["-o", "command=", "-p", String(ppid)], { encoding: "utf8" });
    if (parentCommand.includes("next")) pids.add(ppid);
  }
  return [...pids];
}

// Windows has no lsof/ps: netstat gives the listening PID, and CIM gives its
// parent's PID and command line.
function findDevServerPidsWindows(port) {
  const pids = new Set();
  const netstat = execFileSync("netstat", ["-ano", "-p", "TCP"], { encoding: "utf8", windowsHide: true });
  for (const line of netstat.split(/\r?\n/)) {
    // Columns: Proto, Local Address, Foreign Address, State, PID
    const [proto, local, , state, pid] = line.trim().split(/\s+/);
    if (proto === "TCP" && state === "LISTENING" && local?.endsWith(`:${port}`) && Number(pid)) pids.add(Number(pid));
  }
  for (const pid of [...pids]) {
    const query = `$p = Get-CimInstance Win32_Process -Filter "ProcessId=${pid}"; $q = Get-CimInstance Win32_Process -Filter "ProcessId=$($p.ParentProcessId)"; "$($q.ProcessId)|$($q.CommandLine)"`;
    const out = execFileSync("powershell.exe", ["-NoProfile", "-Command", query], { encoding: "utf8", windowsHide: true }).trim();
    const [ppid, ...command] = out.split("|");
    if (Number(ppid) && command.join("|").includes("next")) pids.add(Number(ppid));
  }
  return [...pids];
}

async function waitForPortFree(port, timeoutMs = 10_000) {
  const start = Date.now();
  while (findDevServerPids(port).length > 0) {
    if (Date.now() - start > timeoutMs) throw new Error(`Port ${port} still in use after ${timeoutMs}ms`);
    await new Promise((r) => setTimeout(r, 200));
  }
}

async function restartDevServer() {
  if (app.isPackaged) throw new Error("There's no dev server in the packaged app");
  const port = new URL(DEV_URL).port || "3001";
  const projectDir = path.join(__dirname, "..");

  for (const pid of findDevServerPids(port)) {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      // Already gone (e.g. the child exited with its parent).
    }
  }
  await waitForPortFree(port);

  const log = fs.openSync(path.join(os.tmpdir(), "rhythm-map-search-next.log"), "a");
  const isWindows = process.platform === "win32";
  // On Windows the bin shim is a .cmd, which Node only runs through a shell,
  // and the shell needs the path quoted since the repo path may contain spaces.
  const nextBin = path.join(projectDir, "node_modules", ".bin", isWindows ? "next.cmd" : "next");
  const child = spawn(isWindows ? `"${nextBin}"` : nextBin, ["dev", "-p", port], {
    cwd: projectDir,
    detached: true,
    shell: isWindows,
    windowsHide: true,
    stdio: ["ignore", log, log],
    env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined },
  });
  child.unref();
  console.log(`Restarted dev server: pid=${child.pid} port=${port}`);

  await waitForServer(DEV_URL, 60_000);
  await win.webContents.session.clearCache();
  win.loadURL(DEV_URL, { extraHeaders: "pragma: no-cache\ncache-control: no-cache\n" });
}

function setAppMenu() {
  // Frameless windows still need a real app menu on macOS — it's what wires Cmd+C/Cmd+V/etc.
  // to text inputs even though there's no visible menu bar on the window itself.
  const template = [
    ...(process.platform === "darwin" ? [{ role: "appMenu" }] : []),
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  win = new BrowserWindow({
    ...getIconBounds(),
    frame: false,
    resizable: false,
    alwaysOnTop: true,
    show: false,
    backgroundColor: "#00000000",
    transparent: true,
    hasShadow: false,
    // A widget, not a window: no taskbar button on Windows/Linux (macOS ignores this).
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
    },
  });

  // Disable HTTP caching entirely so a relaunch always shows the current dev server
  // output — otherwise Chromium's disk cache (persisted across relaunches via the
  // profile dir) can keep serving a stale bundle even after a fresh navigation.
  // Follow the user across Spaces/desktops instead of staying pinned to the one
  // it was opened on — including full-screen Spaces, which are excluded by default.
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  win.webContents.on("did-fail-load", (_e, errorCode, errorDescription) => {
    console.error(`Window failed to load ${appUrl}: ${errorCode} ${errorDescription}`);
  });

  win.webContents.session.clearCache().then(() => {
    win.loadURL(appUrl, { extraHeaders: "pragma: no-cache\ncache-control: no-cache\n" });
  });
  win.once("ready-to-show", () => win.show());

  // Brief grace period so the icon is visible right after launch instead of
  // vanishing instantly if the cursor isn't already sitting on top of it.
  hovering = true;
  currentState = "icon";
  setTimeout(startHoverPolling, INITIAL_GRACE_MS);
}

function setWindowState(bounds, { transparent }) {
  if (!win) return;
  win.setBackgroundColor(transparent ? "#00000000" : "#0a0a0a");
  win.setBounds(bounds, true);
}

function isCursorOverWindow() {
  if (!win) return false;
  const { x, y } = screen.getCursorScreenPoint();
  const bounds = win.getBounds();
  return x >= bounds.x && x < bounds.x + bounds.width && y >= bounds.y && y < bounds.y + bounds.height;
}

// Ground truth for "is the mouse over the app" comes from the OS cursor position
// vs. the window's actual bounds — not DOM mouseenter/leave/mouseout, which don't
// reliably fire for frameless/transparent Chromium windows. Polling here in the
// main process (rather than in the renderer) means it works regardless of what's
// rendered or whether the page has focus.
function startHoverPolling() {
  if (hoverPollTimer) clearInterval(hoverPollTimer);
  hoverPollTimer = setInterval(() => {
    if (!win) return;
    const isOver = isCursorOverWindow();
    if (isOver === hovering) return;
    hovering = isOver;
    if (!hovering && currentState !== "icon") {
      setWindowState(getIconBounds(), { transparent: true });
      currentState = "icon";
    }
    win.webContents.send("dock:hover", hovering);
  }, HOVER_POLL_MS);
}

function showWindow() {
  if (!win) return;
  hovering = false;
  currentState = "icon";
  setWindowState(getIconBounds(), { transparent: true });
  win.show();
}

function hideWindow() {
  win?.hide();
}

function toggleWindow() {
  if (!win) return;
  if (win.isVisible()) hideWindow();
  else showWindow();
}

// Expands straight to the mini view without needing a hover first. `hovering`
// stays false, so the hover poll leaves the window open until the cursor has
// entered and then left it (or the trigger fires again to collapse it).
function openMini() {
  if (!win) return;
  hovering = false;
  currentState = "mini";
  setWindowState(getMiniBounds(), { transparent: true });
  win.show();
  win.focus();
  app.focus({ steal: true });
  win.webContents.send("dock:open");
}

function collapseToIcon() {
  if (!win) return;
  hovering = false;
  currentState = "icon";
  setWindowState(getIconBounds(), { transparent: true });
  win.webContents.send("dock:hover", false);
}

function toggleExpanded() {
  if (!win) return;
  if (win.isVisible() && currentState !== "icon") collapseToIcon();
  else openMini();
}

function isToggleRequest(argv) {
  return argv.some((arg) => arg === TOGGLE_FLAG || arg.startsWith(`${PROTOCOL}://toggle`));
}

function createTray() {
  const iconPath = path.join(__dirname, "icons", "trayIcon.png");
  const icon = nativeImage.createFromPath(iconPath);
  // createFromPath fails silently (returns an empty image) rather than throwing,
  // so a bad path — e.g. a packaging config that didn't bundle electron/icons —
  // would otherwise show up only as "the tray icon is invisible", with no error.
  if (icon.isEmpty()) console.error(`Tray icon failed to load from ${iconPath}`);
  tray = new Tray(icon);
  tray.setToolTip("Rhythm Map Search");
  tray.on("click", toggleWindow);
  tray.on("right-click", () => {
    const menu = Menu.buildFromTemplate([
      { label: win?.isVisible() ? "Close" : "Open", click: toggleWindow },
      { type: "separator" },
      ...(supportsLoginItem()
        ? [
            {
              label: "Start at login",
              type: "checkbox",
              checked: app.getLoginItemSettings().openAtLogin,
              click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked }),
            },
          ]
        : []),
      { label: `Version ${app.getVersion()}`, enabled: false },
      { label: "Quit", click: () => app.quit() },
    ]);
    tray.popUpContextMenu(menu);
  });
}

// Electron's login-item API only exists on macOS and Windows.
function supportsLoginItem() {
  return app.isPackaged && (process.platform === "darwin" || process.platform === "win32");
}

// True exactly once per install (per user profile), for the packaged app.
function consumeFirstRun() {
  if (!app.isPackaged) return false;
  const marker = path.join(app.getPath("userData"), "first-run-done");
  if (fs.existsSync(marker)) return false;
  fs.writeFileSync(marker, new Date().toISOString());
  return true;
}

// Windows (NSIS) and Linux (AppImage) builds update themselves from GitHub
// Releases: download in the background, install on next quit. macOS is left
// out because Squirrel.Mac refuses to update an app that isn't code-signed.
function startAutoUpdates() {
  if (!app.isPackaged || process.platform === "darwin") return;
  if (process.platform === "linux" && !process.env.APPIMAGE) return;
  const { autoUpdater } = require("electron-updater");
  autoUpdater.logger = console;
  const check = () =>
    autoUpdater.checkForUpdatesAndNotify().catch((err) => console.error("Update check failed:", err));
  check();
  setInterval(check, UPDATE_CHECK_INTERVAL_MS);
}

ipcMain.handle("dock:icon", () => {
  currentState = "icon";
  setWindowState(getIconBounds(), { transparent: true });
});
ipcMain.handle("dock:mini", () => {
  currentState = "mini";
  setWindowState(getMiniBounds(), { transparent: true });
});
ipcMain.handle("dock:full", () => {
  currentState = "full";
  setWindowState(getFullBounds(), { transparent: true });
});
ipcMain.handle("dev:restart-server", restartDevServer);
ipcMain.handle("dev:is-dev", () => !app.isPackaged);

// A second launch (e.g. `electron . --toggle`) just hands its argv to the
// running instance and exits without building any UI of its own.
const isPrimaryInstance = app.requestSingleInstanceLock();
if (!isPrimaryInstance) app.quit();
app.on("second-instance", (_event, argv) => {
  if (isToggleRequest(argv)) toggleExpanded();
  // Anything else is someone clicking the Start menu / desktop / Dock shortcut
  // while it's already running — show them the widget rather than nothing.
  else openMini();
});

// macOS delivers PROTOCOL:// URLs here rather than via argv. It can fire before
// the window exists (the URL is what launched the app), so defer until then.
let pendingToggle = isToggleRequest(process.argv);
app.on("open-url", (event, url) => {
  event.preventDefault();
  if (!url.startsWith(`${PROTOCOL}://toggle`)) return;
  if (win) toggleExpanded();
  else pendingToggle = true;
});

app.whenReady().then(async () => {
  if (!isPrimaryInstance) return;
  initLogger();
  setAppMenu();
  if (app.isPackaged) {
    try {
      appUrl = await startProductionServer();
    } catch (err) {
      console.error("Failed to start the bundled server:", err);
      app.quit();
      return;
    }
  }
  // Only the packaged app registers the URL scheme — in dev, the OS would map
  // it to the bare Electron.app bundle, which doesn't know about this project.
  if (app.isPackaged) app.setAsDefaultProtocolClient(PROTOCOL);
  // A corner widget is only useful if it's already there, so the first launch
  // after install turns on start-at-login (the tray checkbox owns it after
  // that) and opens the widget so a new user sees where it lives.
  if (consumeFirstRun()) {
    if (supportsLoginItem()) app.setLoginItemSettings({ openAtLogin: true });
    pendingToggle = true;
    console.log("First run: enabled start at login and opening the widget.");
  }
  createWindow();
  createTray();
  startAutoUpdates();
  if (pendingToggle) win.webContents.once("did-finish-load", openMini);
  console.log("App ready: window and tray created.");
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

app.on("before-quit", () => {
  serverProcess?.kill();
});

// Mirrors console.log/warn/error to a file under the app's userData dir so a user
// hitting a platform-specific bug (most likely on Windows, since that's the OS
// least tested locally) can send back one file instead of a screen recording.
const fs = require("fs");
const path = require("path");
const { app } = require("electron");

function formatArg(a) {
  if (a instanceof Error) return a.stack || String(a);
  if (typeof a === "object" && a !== null) {
    try {
      return JSON.stringify(a);
    } catch {
      return String(a);
    }
  }
  return String(a);
}

function initLogger() {
  const logDir = path.join(app.getPath("userData"), "logs");
  fs.mkdirSync(logDir, { recursive: true });
  const logPath = path.join(logDir, "main.log");
  const stream = fs.createWriteStream(logPath, { flags: "a" });

  stream.write(
    [
      "",
      `===== Session started ${new Date().toISOString()} =====`,
      `platform=${process.platform} arch=${process.arch}`,
      `electron=${process.versions.electron} node=${process.versions.node}`,
      `isPackaged=${app.isPackaged} version=${app.getVersion()}`,
      "",
    ].join("\n"),
  );

  for (const level of /** @type {const} */ (["log", "warn", "error"])) {
    const original = console[level].bind(console);
    console[level] = (...args) => {
      original(...args);
      stream.write(`[${new Date().toISOString()}] [${level}] ${args.map(formatArg).join(" ")}\n`);
    };
  }

  process.on("uncaughtException", (err) => {
    console.error("Uncaught exception:", err);
  });
  process.on("unhandledRejection", (reason) => {
    console.error("Unhandled rejection:", reason);
  });

  console.log(`Logging to ${logPath}`);
  return logPath;
}

module.exports = { initLogger };

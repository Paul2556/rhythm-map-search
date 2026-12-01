const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  isElectron: true,
  toIcon: () => ipcRenderer.invoke("dock:icon"),
  toMini: () => ipcRenderer.invoke("dock:mini"),
  toFull: () => ipcRenderer.invoke("dock:full"),
  isDev: () => ipcRenderer.invoke("dev:is-dev"),
  restartDevServer: () => ipcRenderer.invoke("dev:restart-server"),
  onHoverChange: (cb) => {
    const listener = (_event, hovering) => cb(hovering);
    ipcRenderer.on("dock:hover", listener);
    return () => ipcRenderer.removeListener("dock:hover", listener);
  },
  onOpen: (cb) => {
    const listener = () => cb();
    ipcRenderer.on("dock:open", listener);
    return () => ipcRenderer.removeListener("dock:open", listener);
  },
});

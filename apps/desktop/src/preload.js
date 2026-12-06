const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("visroDesktop", {
  getAppInfo: () => ipcRenderer.invoke("visro:get-app-info"),
  checkNetwork: () => ipcRenderer.invoke("visro:check-network"),
  notify: (payload) => ipcRenderer.invoke("visro:notify", payload),
  retryConnection: () => ipcRenderer.invoke("visro:retry-connection"),
});

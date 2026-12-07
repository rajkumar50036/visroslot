const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("visroDesktop", {
  getAppInfo: () => ipcRenderer.invoke("visro:get-app-info"),
  checkNetwork: () => ipcRenderer.invoke("visro:check-network"),
  notify: (payload) => ipcRenderer.invoke("visro:notify", payload),
  retryConnection: () => ipcRenderer.invoke("visro:retry-connection"),
  canGoBack: () => ipcRenderer.invoke("visro:can-go-back"),
  goBack: () => ipcRenderer.invoke("visro:go-back"),
  openExternal: (url) => ipcRenderer.invoke("visro:open-external", url),
  installAppUpdate: (url) => ipcRenderer.invoke("visro:install-app-update", url),
  focusWindow: () => ipcRenderer.invoke("visro:focus-window"),
});

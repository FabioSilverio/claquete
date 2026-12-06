const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("claquete", {
  isElectron: true,
  setTheme: (t) => ipcRenderer.invoke("theme", t),
  printPDF: (name) => ipcRenderer.invoke("print-pdf", name),
  googleAuth: (clientId, scope) => ipcRenderer.invoke("google-auth", clientId, scope),
  onUpdateReady: (cb) => ipcRenderer.on("update-ready", (_e, version) => cb(version)),
  installUpdate: () => ipcRenderer.invoke("install-update"),
});

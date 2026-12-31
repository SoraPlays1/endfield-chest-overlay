const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('app', {
  send: (name, data) => ipcRenderer.send(name, data),
  on: (name, fn) => ipcRenderer.on(name, (_e, data) => fn(data)),
});

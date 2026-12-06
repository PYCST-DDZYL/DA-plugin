const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('settings', {
  ready: () => ipcRenderer.send('settings:ready'),
  onState: fn => ipcRenderer.on('settings:state', (_, s) => fn(s)),
  setFx: patch => ipcRenderer.send('settings:fx', patch),
  scale: dir => ipcRenderer.send('settings:scale', dir),
  home: () => ipcRenderer.send('settings:home'),
  demo: () => ipcRenderer.send('settings:demo'),
  quit: () => ipcRenderer.send('settings:quit'),
  close: () => ipcRenderer.send('settings:close'),
  setStay: on => ipcRenderer.send('settings:stay', on),
})

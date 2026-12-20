const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('settings', {
  ready: () => ipcRenderer.send('settings:ready'),
  onState: fn => ipcRenderer.on('settings:state', (_, s) => fn(s)),
  scale: dir => ipcRenderer.send('settings:scale', dir),
  share: n => ipcRenderer.send('settings:share', n),
  home: () => ipcRenderer.send('settings:home'),
  tryOut: (group, only) => ipcRenderer.send('settings:try', group, only),
  quit: () => ipcRenderer.send('settings:quit'),
  close: () => ipcRenderer.send('settings:close'),
  setStay: on => ipcRenderer.send('settings:stay', on),
  setFollow: mode => ipcRenderer.send('settings:follow', mode),
})

const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('buddy', {
  onLevel: fn => ipcRenderer.on('level', (_, lv) => fn(lv)),
  dragStart: p => ipcRenderer.send('drag-start', p),
  dragMove: p => ipcRenderer.send('drag-move', p),
  dragEnd: () => ipcRenderer.send('drag-end'),
  zoom: dir => ipcRenderer.send('zoom', dir),
  menu: () => ipcRenderer.send('menu'),
  hover: on => ipcRenderer.send('hover', on),
  onLeave: fn => ipcRenderer.on('leave', () => fn()),
  onFx: fn => ipcRenderer.on('fx', (_, fx) => fn(fx)),
  onDemo: fn => ipcRenderer.on('demo', (_, text) => fn(text)),
  onAct: fn => ipcRenderer.on('act', (_, kind) => fn(kind)),
  onPause: fn => ipcRenderer.on('pause', (_, on) => fn(on)),
})

const { app, BrowserWindow, ipcMain, screen } = require('electron')
const fs = require('fs')
const path = require('path')
const { Activity } = require('./activity')

// One buddy at a time: a second launch (every new Claude Code session tries)
// just exits.
if (!app.requestSingleInstanceLock()) {
  app.quit()
  process.exit(0)
}

// Window size at scale 1; the model fills it.
const BASE_W = 220
const BASE_H = 250
const MIN_SCALE = 0.5
const SCALE_STEP = 1.1 // each ＋/－ press
// The largest size follows the screen: at most 40% of its usable height.
function maxScale() {
  const h = screen.getPrimaryDisplay().workAreaSize.height
  return Math.max(1, Math.min(2.4, (h * 0.4) / BASE_H))
}

const configFile = () => path.join(app.getPath('userData'), 'config.json')
const DEFAULT_FX = {
  head: true, body: true, blink: true, eyes: true, mouth: true, // 动作
  sweat: true, tongue: true, smile: true, tilt: true, hop: true, // 表情
  strength: 1, speed: 1, // 晃动
}
let config = { scale: 1, x: null, y: null, manualLevel: null, fx: { ...DEFAULT_FX } }
try {
  config = { ...config, ...JSON.parse(fs.readFileSync(configFile(), 'utf8')) }
} catch {}
config.fx = { ...DEFAULT_FX, ...(config.fx || {}) }
config.manualLevel = null // a fixed level never outlives a restart
let saveTimer = null
function saveConfig() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    try {
      fs.mkdirSync(path.dirname(configFile()), { recursive: true })
      fs.writeFileSync(configFile(), JSON.stringify(config, null, 2))
    } catch {}
  }, 300)
}

let win = null
let activity = null
let liveLevel = 0

// ---- when to show --------------------------------------------------------------
// Only a Claude Code session launches the buddy (the plugin's session.start),
// so normal chats never bring it up. Once up it stays put: switching windows,
// idling or long thinking never hide it. Each launch passes the Claude Code
// process id (--claude-pid=N); when every one of them has exited the buddy
// leaves too, and the next Claude Code session brings it back. A launch with
// no pid (the desktop shortcut, `npm start`) stays until 退出.
const PID_CHECK_MS = 3000
const claudePids = new Set()
const snapshotMode = !!process.env.WOBBLE_SNAPSHOT

function addPids(argv) {
  for (const a of argv) {
    const m = /^--claude-pid=(\d+)$/.exec(a)
    if (m && Number(m[1]) > 0) claudePids.add(Number(m[1]))
  }
}
function alive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return e.code === 'EPERM' // exists, but not ours to signal
  }
}
function checkPids() {
  if (!claudePids.size || snapshotMode) return
  for (const pid of claudePids) if (!alive(pid)) claudePids.delete(pid)
  if (!claudePids.size) app.quit()
}

function updateVisibility() {
  if (!win || snapshotMode) return
  // Some apps (full-screen, games) push "topmost" windows down; reassert.
  if (!win.isAlwaysOnTop()) win.setAlwaysOnTop(true, 'floating')
  if (win.isVisible()) return
  win.showInactive()
  if (process.env.WOBBLE_DEBUG) {
    fs.appendFileSync(process.env.WOBBLE_DEBUG, `${new Date().toISOString()} shown bounds=${JSON.stringify(win.getBounds())}\n`)
  }
}

function sizeFor(scale) {
  return { width: Math.round(BASE_W * scale), height: Math.round(BASE_H * scale) }
}

function defaultPosition(size) {
  const wa = screen.getPrimaryDisplay().workArea
  return { x: wa.x + wa.width - size.width - 60, y: wa.y + wa.height - size.height - 40 }
}

// A saved spot that no longer shows enough of the buddy (a screen unplugged,
// dragged off the edge) falls back to the bottom-right corner.
function onScreen(pos, size) {
  const wa = screen.getDisplayMatching({ ...pos, ...size }).workArea
  const visW = Math.min(pos.x + size.width, wa.x + wa.width) - Math.max(pos.x, wa.x)
  const visH = Math.min(pos.y + size.height, wa.y + wa.height) - Math.max(pos.y, wa.y)
  return visW >= size.width * 0.5 && visH >= size.height * 0.5
}

function createWindow() {
  config.scale = Math.max(MIN_SCALE, Math.min(maxScale(), config.scale || 1))
  const size = sizeFor(config.scale)
  let pos = config.x == null ? defaultPosition(size) : { x: config.x, y: config.y }
  if (!onScreen(pos, size)) pos = defaultPosition(size)
  win = new BrowserWindow({
    ...size,
    ...pos,
    transparent: true,
    frame: false,
    resizable: false,
    hasShadow: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: true,
    backgroundColor: '#00000000',
    show: snapshotMode,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  })
  win.setAlwaysOnTop(true, 'floating')
  win.loadFile(path.join(__dirname, 'index.html'))
  win.on('moved', () => {
    const [x, y] = win.getPosition()
    config.x = x
    config.y = y
    saveConfig()
  })
}

function sendLevel() {
  if (!win) return
  const lv = config.manualLevel ?? liveLevel
  win.webContents.send('level', lv)
}

function sendFx() {
  if (win) win.webContents.send('fx', config.fx)
}

app.whenReady().then(() => {
  if (process.platform === 'darwin' && app.dock) app.dock.hide() // a buddy, not an app in the Dock
  addPids(process.argv)
  createWindow()
  activity = new Activity()
  activity.on('level', lv => {
    liveLevel = lv
    sendLevel()
  })
  activity.start()
  setInterval(updateVisibility, 1000)
  setInterval(checkPids, PID_CHECK_MS)
  app.on('before-quit', () => activity.stop())
  win.webContents.on('did-finish-load', () => {
    sendFx()
    sendLevel()
    // WOBBLE_DEMO=1: play the demo on start (for checking it by eye).
    if (process.env.WOBBLE_DEMO) setTimeout(runDemo, 1500)
  })

  // Self-check: WOBBLE_SNAPSHOT=<dir> saves frames at each level, then quits.
  const snapDir = process.env.WOBBLE_SNAPSHOT
  if (snapDir) {
    if (process.env.WOBBLE_FX) config.fx = { ...config.fx, ...JSON.parse(process.env.WOBBLE_FX) }
    fs.mkdirSync(snapDir, { recursive: true })
    win.webContents.on('console-message', (_e, _lvl, msg) => fs.appendFileSync(path.join(snapDir, 'console.txt'), msg + '\n'))
    const shots = [[0, 0], [0, 1], [4, 2], [4, 3], [5, 4], [6, 5], [6, 6]]
    let k = 0
    const next = () => {
      if (k >= shots.length) {
        return snapSettings().catch(e => {
          fs.appendFileSync(path.join(snapDir, 'console.txt'), `SNAPERR ${e && e.stack}\n`)
          app.quit()
        })
      }
      const [lv, n] = shots[k++]
      config.manualLevel = lv
      sendLevel()
      setTimeout(async () => {
        const img = await win.webContents.capturePage()
        fs.writeFileSync(path.join(snapDir, `shot${n}_lv${lv}.png`), img.toPNG())
        next()
      }, n === 0 ? 4000 : 1100 + n * 170)
    }
    const snapSettings = async () => {
      openSettings()
      const sw = settingsWin
      await new Promise(r => sw.webContents.once('did-finish-load', r))
      await new Promise(r => setTimeout(r, 600))
      const pages = [['home', ''], ['motion', "go('motion')"], ['faces', "go('faces')"], ['sway', "stack.length=1;go('sway')"], ['size', "stack.length=1;go('size')"], ['about', "stack.length=1;go('about')"]]
      for (const [name, js] of pages) {
        if (js) await sw.webContents.executeJavaScript(js)
        await new Promise(r => setTimeout(r, 250))
        const img = await sw.webContents.capturePage()
        fs.writeFileSync(path.join(snapDir, `settings_${name}.png`), img.toPNG())
      }
      // ＋ until the cap, then check it stopped there.
      for (let i = 0; i < 30; i++) setScale(config.scale * SCALE_STEP)
      fs.appendFileSync(path.join(snapDir, 'console.txt'), `SCALE max=${maxScale().toFixed(3)} reached=${config.scale.toFixed(3)} bounds=${JSON.stringify(win.getBounds())}
`)
      for (let i = 0; i < 30; i++) setScale(config.scale / SCALE_STEP)
      fs.appendFileSync(path.join(snapDir, 'console.txt'), `SCALE min=${MIN_SCALE} reached=${config.scale.toFixed(3)}
`)
      setScale(1)
      app.quit()
    }
    next()
  }
})

app.on('window-all-closed', () => app.quit())
// Every new Claude Code session (or /DA, or the shortcut) launches us again.
app.on('second-instance', (_e, argv) => {
  addPids(argv)
  bringToCursorScreen()
  updateVisibility()
})

// Summoned while sitting on another screen (or too small to notice): come to
// the screen the mouse is on, so "I can't see it" never means "it's elsewhere".
function bringToCursorScreen() {
  if (!win) return
  const here = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const b = win.getBounds()
  if (screen.getDisplayMatching(b).id === here.id && onScreen(b, b)) return
  const size = sizeFor(config.scale)
  const wa = here.workArea
  const x = wa.x + wa.width - size.width - 60
  const y = wa.y + wa.height - size.height - 40
  win.setBounds({ x, y, ...size })
  config.x = x
  config.y = y
  saveConfig()
}

// ---- dragging: the renderer reports screen coordinates -------------------------
let drag = null
ipcMain.on('drag-start', (_, p) => {
  const [x, y] = win.getPosition()
  drag = { dx: p.x - x, dy: p.y - y }
})
ipcMain.on('drag-move', (_, p) => {
  if (!drag) return
  win.setPosition(Math.round(p.x - drag.dx), Math.round(p.y - drag.dy))
})
ipcMain.on('drag-end', () => {
  drag = null
})

// ---- zoom: wheel, anchored at the bottom centre --------------------------------
function setScale(next) {
  const scale = Math.max(MIN_SCALE, Math.min(maxScale(), next))
  const b = win.getBounds()
  const size = sizeFor(scale)
  const cx = b.x + b.width / 2
  const bottom = b.y + b.height
  // Grow from the bottom centre, but keep the whole buddy on its screen.
  const wa = screen.getDisplayMatching(b).workArea
  const x = Math.max(wa.x, Math.min(Math.round(cx - size.width / 2), wa.x + wa.width - size.width))
  const y = Math.max(wa.y, Math.min(Math.round(bottom - size.height), wa.y + wa.height - size.height))
  win.setBounds({ x, y, ...size })
  config.scale = scale
  config.x = x
  config.y = y
  saveConfig()
  sendSettingsState()
}
ipcMain.on('zoom', (_, dir) => setScale(config.scale * (dir > 0 ? 1.08 : 1 / 1.08)))

// ---- settings panel ------------------------------------------------------------
let settingsWin = null
let demoTimer = null

// The demo walks through every state, in the order a task goes, with a caption
// on the buddy saying which one it is. Pressing the button again stops it.
const DEMO = [
  [0, '闲着 · 轻轻摇', 3500],
  [1, '思考 · 慢晃', 3500],
  [2, '干活 · 中晃', 4000],
  [3, '很忙 · 快晃 + 甩汗', 4000],
  [4, '超忙 · 狂晃 + 吐舌', 5000],
  [6, '做完了 · 庆祝', 3500],
  [5, '等你回复 · 歪头', 4000],
]
let demoIndex = -1
function sendDemo() {
  const step = DEMO[demoIndex]
  if (win) win.webContents.send('demo', step ? `${step[1]}（${demoIndex + 1}/${DEMO.length}）` : '')
  sendSettingsState()
}
function stopDemo() {
  clearTimeout(demoTimer)
  demoTimer = null
  demoIndex = -1
  config.manualLevel = null
  sendLevel()
  sendDemo()
}
function runDemo() {
  if (demoIndex >= 0) return stopDemo()
  const step = () => {
    demoIndex++
    if (demoIndex >= DEMO.length) return stopDemo()
    config.manualLevel = DEMO[demoIndex][0]
    sendLevel()
    sendDemo()
    demoTimer = setTimeout(step, DEMO[demoIndex][2])
  }
  step()
}

function sendSettingsState() {
  if (!settingsWin) return
  settingsWin.webContents.send('settings:state', {
    fx: config.fx,
    scale: config.scale,
    scaleMin: MIN_SCALE,
    scaleMax: maxScale(),
    demo: demoIndex >= 0,
  })
}

function openSettings() {
  if (settingsWin) {
    settingsWin.focus()
    return
  }
  const W = 300
  const H = 400
  const b = win.getBounds()
  const wa = screen.getDisplayMatching(b).workArea
  // Beside the buddy, on whichever side has room.
  let x = b.x - W - 4
  if (x < wa.x) x = b.x + b.width + 4
  x = Math.max(wa.x, Math.min(x, wa.x + wa.width - W))
  const y = Math.max(wa.y, Math.min(b.y + b.height - H, wa.y + wa.height - H))
  settingsWin = new BrowserWindow({
    width: W,
    height: H,
    x,
    y,
    transparent: true,
    frame: false,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    backgroundColor: '#00000000',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload-settings.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  settingsWin.setAlwaysOnTop(true, 'floating')
  settingsWin.loadFile(path.join(__dirname, 'settings.html'))
  settingsWin.once('ready-to-show', () => settingsWin && settingsWin.show())
  if (!snapshotMode) settingsWin.on('blur', () => settingsWin && settingsWin.close())
  settingsWin.on('closed', () => {
    settingsWin = null
    updateVisibility()
  })
}

ipcMain.on('menu', openSettings)
ipcMain.on('settings:ready', sendSettingsState)
ipcMain.on('settings:fx', (_, patch) => {
  config.fx = { ...config.fx, ...patch }
  saveConfig()
  sendFx()
  sendSettingsState()
})
ipcMain.on('settings:reset-fx', () => {
  config.fx = { ...DEFAULT_FX }
  saveConfig()
  sendFx()
  sendSettingsState()
})
ipcMain.on('settings:scale', (_, dir) => setScale(config.scale * (dir > 0 ? SCALE_STEP : 1 / SCALE_STEP)))
ipcMain.on('settings:home', () => {
  const wa = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
  const b = win.getBounds()
  win.setPosition(wa.x + wa.width - b.width - 60, wa.y + wa.height - b.height - 40)
})
ipcMain.on('settings:demo', runDemo)
ipcMain.on('settings:quit', () => app.quit())
ipcMain.on('settings:close', () => settingsWin && settingsWin.close())

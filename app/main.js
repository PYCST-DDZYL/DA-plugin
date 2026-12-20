const { app, BrowserWindow, ipcMain, screen } = require('electron')
const fs = require('fs')
const path = require('path')
const os = require('os')
const { spawn, execFile } = require('child_process')
const { Activity, agentOfFile } = require('./activity')
const { Foreground, ancestors } = require('./foreground')

// One buddy at a time: a second launch (/DA, or a new conversation checking
// in) hands its arguments to the running one and exits. It also says which version
// it is: after a plugin update the running (older) buddy hands over to the new
// one instead of carrying on with old code until the next reboot.
const LOCK = {
  version: app.getVersion(),
  exe: process.execPath,
  app: app.getAppPath(),
  argv: process.argv.filter(a => /^--(claude-(pid|dir)|codex-home|session|ask-dir)=|^--summon$/.test(a)),
}
// Started by an older buddy that is handing over: wait for it to be gone.
const afterPid = Number((/^--after-pid=(\d+)$/.exec(process.argv.find(a => a.startsWith('--after-pid=')) || '') || [])[1])
if (afterPid) {
  const nap = new Int32Array(new SharedArrayBuffer(4))
  for (const end = Date.now() + 8000; Date.now() < end; Atomics.wait(nap, 0, 0, 100)) {
    try {
      process.kill(afterPid, 0)
    } catch {
      break
    }
  }
}
// After a handover the old buddy may still be closing: give it a little longer.
let locked = app.requestSingleInstanceLock(LOCK)
if (!locked && afterPid) {
  const nap = new Int32Array(new SharedArrayBuffer(4))
  for (const end = Date.now() + 5000; !locked && Date.now() < end; ) {
    Atomics.wait(nap, 0, 0, 250)
    locked = app.requestSingleInstanceLock(LOCK)
  }
}
if (!locked) {
  app.quit()
  process.exit(0)
}
// A conversation that merely started (--if-running) only tells a buddy that
// is already out about itself (above). With none out, it opens nothing: DA
// comes up only when called (/DA, $DA, the shortcut).
if (process.argv.includes('--if-running')) {
  app.quit()
  process.exit(0)
}
// Linux: many distributions block Chromium's sandbox helper; the buddy only
// ever loads its own local files, so run without it rather than not at all.
if (process.platform === 'linux') app.commandLine.appendSwitch('no-sandbox')
// Linux: 'no-sandbox' above does not reach the pages, which Electron still
// runs in Chromium's seccomp sandbox (--enable-sandbox). There the page could
// not create shared memory (platform_shared_memory_region_posix.cc: "Creating
// shared memory ... failed: No such process", thousands a minute), so WebGL
// never started ("WebGL unsupported": nothing drawn) and every few seconds the
// page died on a FATAL ("page gone crashed" in da.log) and was reloaded. Seen
// on Arch, kernel 7.3, glibc 2.44, Wayland, NVIDIA, Electron 33. The pages only
// load the buddy's own files (no remote content, contextIsolation on,
// nodeIntegration off), so on Linux they run unsandboxed like the rest.
const PAGE_SANDBOX = process.platform !== 'linux'

// ---- size: follows the screen the buddy is on -------------------------------
const BASE_W = 220 // window size at scale 1; the model fills it
const BASE_H = 250
const MIN_SCALE = 0.5
const SCALE_STEP = 1.1 // the self-check's zoom step
const MAX_SHARE = 0.3 // the figure at most 30% of its screen's height
// The figure itself is about this much of the window's height: the rest, above
// it, is room for hops, notes and the caption.
const FIG = 0.73
const DEFAULT_SHARE = 0.2 // a first start: 20% of it
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
function displayOf(bounds) {
  return bounds ? screen.getDisplayMatching(bounds) : screen.getPrimaryDisplay()
}
function maxScale(bounds) {
  const h = displayOf(bounds).bounds.height
  return clamp((h * MAX_SHARE) / (FIG * BASE_H), 0.6, 6)
}
// The size the settings panel shows and takes: the figure's height, in % of its screen's height.
const shareOf = (scale, bounds) => (FIG * BASE_H * scale * 100) / displayOf(bounds).bounds.height
const scaleOf = (share, bounds) => (share * displayOf(bounds).bounds.height) / (FIG * BASE_H * 100)
function defaultScale(bounds) {
  const h = displayOf(bounds).workArea.height
  return clamp((h * DEFAULT_SHARE) / BASE_H, MIN_SCALE, maxScale(bounds))
}

const configFile = () => path.join(app.getPath('userData'), 'config.json')
const DEFAULT_FX = {
  head: true, body: true, blink: true, eyes: true, mouth: true, // 动作
  sweat: true, tongue: true, smile: true, tilt: true, hop: true, // 表情
  strength: 1, speed: 1, // 晃动
}
// stay: true  = 一直留在桌面 (every app, every screen, even after Claude Code closes)
//       false = 只在 Claude Code 里 (shown while a Claude Code window is in front;
//               leaves with the last Claude Code session)
let config = { scale: null, x: null, y: null, stay: true, manualLevel: null, fx: { ...DEFAULT_FX } }
try {
  config = { ...config, ...JSON.parse(fs.readFileSync(configFile(), 'utf8')) }
} catch {}
// The motion is not adjustable: every effect on, at its normal strength and speed.
config.fx = { ...DEFAULT_FX }
// A hand-edited or damaged config.json: anything not a usable number is dropped
// (a NaN size would leave the window unable to open).
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null)
config.scale = num(config.scale) && config.scale > 0 ? config.scale : null
config.x = num(config.x)
config.y = num(config.y)
if (config.x == null || config.y == null) config.x = config.y = null
config.stay = config.stay !== false
// 跟随范围: 'one' only the conversation DA was called from, 'agent' all of that
// agent's conversations, 'all' every agent's, added together.
const FOLLOW = ['one', 'agent', 'all']
if (!FOLLOW.includes(config.follow)) config.follow = 'one'
config.manualLevel = null // a fixed level never outlives a restart
let saveTimer = null
function saveConfig() {
  if (process.env.WOBBLE_SNAPSHOT) return // the self-check must not touch the user's settings
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    saveTimer = null
    try {
      fs.mkdirSync(path.dirname(configFile()), { recursive: true })
      fs.writeFileSync(configFile(), JSON.stringify(config, null, 2))
    } catch {}
  }, 300)
}

// Write now any change still waiting in saveConfig's delay.
function flushConfig() {
  if (!saveTimer || process.env.WOBBLE_SNAPSHOT) return
  clearTimeout(saveTimer)
  saveTimer = null
  try {
    fs.writeFileSync(configFile(), JSON.stringify(config, null, 2))
  } catch {}
}

let win = null
let activity = null
let liveLevel = 0
const live = w => !!w && !w.isDestroyed()

// Never let a stray error pop up a dialog on someone's desktop: note it in
// errors.log (next to config.json) and carry on.
process.on('uncaughtException', e => {
  try {
    fs.appendFileSync(path.join(app.getPath('userData'), 'errors.log'), `${new Date().toISOString()} ${e && e.stack}
`)
  } catch {}
})

// ---- when to show --------------------------------------------------------------
// Only a call launches the buddy (/DA in Claude Code, $DA in Codex, the
// shortcut); a conversation that starts while it is out joins it quietly
// (--if-running), so it never pops up uncalled. Each passes the Claude Code
// process id (--claude-pid=N). In 只在 Claude Code 里 mode the buddy shows while the
// window in front belongs to one of those sessions (the Claude app, or the
// terminal / editor it runs in) and leaves when the last of them has exited.
// A launch with no pid (the desktop shortcut) has no session to follow: it
// still shows on the Claude app's Code page, and stays until quit.
const PID_CHECK_MS = 3000
const timers = []
let quitting = false
// Why DA left or what went wrong, kept small: ~/.da-plugin/da.log
const DA_LOG = path.join(os.homedir(), '.da-plugin', 'da.log')
function note(text) {
  const line = `${new Date().toISOString()} v${app.getVersion()} ${text}\n`
  if (process.env.WOBBLE_DEBUG) fs.appendFileSync(process.env.WOBBLE_DEBUG, line)
  try {
    fs.mkdirSync(path.dirname(DA_LOG), { recursive: true })
    if (fs.existsSync(DA_LOG) && fs.statSync(DA_LOG).size > 64 * 1024) fs.renameSync(DA_LOG, DA_LOG + '.old')
    fs.appendFileSync(DA_LOG, line)
  } catch {}
}
process.on('uncaughtException', e => note(`error ${String((e && e.stack) || e).slice(0, 600)}`))
function quit(why = '') {
  note(`quit ${why}`)
  if (quitting) return
  quitting = true
  app.quit()
}
const SUMMON_MS = 8000 // /DA always shows it for a moment, whatever the mode
const claudePids = new Map() // pid -> its ancestor pids (incl. itself)
const snapshotMode = !!process.env.WOBBLE_SNAPSHOT
const foreground = new Foreground()
let fgPid = 0
let fgTag = '-'
// A buddy taking over from an older one without a call keeps to the rules
// (no 8 s "here I am"); any other start was a call.
let summonedAt = afterPid && !process.argv.includes('--summon') ? 0 : Date.now()
let dragging = false

// Sessions run with their own CLAUDE_CONFIG_DIR keep transcripts there.
const claudeDirs = new Set()
function addDirs(argv) {
  for (const a of argv) {
    const m = /^--claude-dir=(.+)$/.exec(a)
    if (m && !claudeDirs.has(m[1])) {
      claudeDirs.add(m[1])
      activity?.addRoot(path.join(m[1], 'projects'))
    }
  }
}
// Codex sessions (--codex-home=<CODEX_HOME>) keep their rollouts in sessions/.
const codexDirs = new Set()
function addCodex(argv) {
  for (const a of argv) {
    const m = /^--codex-home=(.+)$/.exec(a)
    if (m && !codexDirs.has(m[1])) {
      codexDirs.add(m[1])
      activity?.addRoot(path.join(m[1], 'sessions'))
    }
  }
}
// Several conversations at once: the buddy follows one, its owner. A launch
// names its conversation (--session=<transcript path or session id>, with
// its --claude-pid); /DA adds --summon and makes that one the owner. A
// conversation that merely starts does not take over. When the owner ends,
// the most recently opened conversation still running takes over.
// (Codex's /DA skill can't name its conversation: the one that just wrote is
// taken, activity.claimRecent.) Asks to approve something still knock from
// any conversation, so none sits waiting unseen.
const convs = new Map() // pid -> { key, at }
let ownerPid = 0 // 0 none, -1 claimed with no pid known (kept until the next /DA)
let ownerKey = null
// Which coding agent DA answers to: the one it was last called from.
let ownerAgent = null // 'claude', 'codex', or null (both)
const codexPids = new Set() // Codex processes (start.ps1 passes --codex-home with them)
function agentOf(pid, key) {
  if (!key && pid > 0) key = convs.get(pid)?.key
  if (key) return agentOfFile(key)
  if (pid > 0) return codexPids.has(pid) ? 'codex' : 'claude'
  return null
}
function setAgent(agent) {
  if (!agent || agent === ownerAgent) return
  ownerAgent = agent
  if (process.env.WOBBLE_DEBUG) fs.appendFileSync(process.env.WOBBLE_DEBUG, `${new Date().toISOString()} agent ${agent}\n`)
  activity?.setAgent(agent)
}
function setOwner(pid, key) {
  setAgent(agentOf(pid, key))
  ownerPid = pid
  if (process.env.WOBBLE_DEBUG && (key || null) !== ownerKey) fs.appendFileSync(process.env.WOBBLE_DEBUG, `${new Date().toISOString()} owner ${pid} ${key}\n`)
  ownerKey = key || null
  activity?.setOwner(ownerKey)
}
function pickOwner() {
  if (ownerPid === -1 || (ownerPid > 0 && claudePids.has(ownerPid))) return
  let best = 0
  for (const [pid, c] of convs) if (claudePids.has(pid) && (!best || c.at > convs.get(best).at)) best = pid
  setOwner(best, best ? convs.get(best).key : null)
}
function addConvs(argv, pid) {
  const now = Date.now()
  const arg = name => {
    const m = argv.map(a => new RegExp('^--' + name + '=(.+)$').exec(a)).find(Boolean)
    return m ? m[1] : null
  }
  const key = arg('session')
  if (pid > 0 && key) convs.set(pid, { key, at: now })
  for (const a of argv) {
    const m = /^--conv=(\d+)=(.+)$/.exec(a) // handed over by an older buddy
    if (m) convs.set(Number(m[1]), { key: m[2], at: now })
  }
  const summon = argv.includes('--summon')
  const fromCodex = argv.some(a => a.startsWith('--codex-home='))
  if (summon && fromCodex) setAgent('codex')
  const file = summon && !(pid > 0 && key) ? activity?.claimRecent(15000, fromCodex ? 'codex' : null) : null
  if (summon && pid > 0 && key) setOwner(pid, key)
  else if (file) {
    if (pid > 0) convs.set(pid, { key: file, at: now })
    setOwner(pid > 0 ? pid : -1, file)
  } else if (arg('owner')) {
    const o = Number(arg('owner'))
    setOwner(o, o > 0 ? convs.get(o)?.key : arg('owner-key'))
  } else pickOwner()
}
// Where Claude Code sessions put their "needs your click" flags: their copy
// of the plugin's app folder (--ask-dir), which is not this copy's when this
// buddy was started from Codex's.
const askDirs = new Set()
function addPids(argv) {
  for (const a of argv) {
    const m = /^--ask-dir=(.+)$/.exec(a)
    if (m) askDirs.add(path.resolve(m[1]))
  }
  addDirs(argv)
  addCodex(argv)
  if (argv.some(a => a.startsWith('--codex-home='))) {
    for (const a of argv) {
      const m = /^--claude-pid=(\d+)$/.exec(a)
      if (m) codexPids.add(Number(m[1]))
    }
  }
  let first = 0
  for (const a of argv) {
    const m = /^--claude-pid=(\d+)$/.exec(a)
    const pid = m ? Number(m[1]) : 0
    if (pid > 0 && !first) first = pid
    if (pid > 0 && !claudePids.has(pid)) {
      hadSessions = true
      claudePids.set(pid, new Set([pid]))
      ancestors(pid).then(ids => {
        if (claudePids.has(pid)) claudePids.set(pid, new Set(ids))
        updateVisibility()
      })
    }
  }
  addConvs(argv, first)
}
function alive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return e.code === 'EPERM' // exists, but not ours to signal
  }
}
// Leave once every session we followed has ended, unless 一直留在桌面 is on.
// Also covers switching it off after Claude Code was closed (once the settings
// window is shut). A launch that never had a session (the shortcut) stays.
let hadSessions = false
function checkPids() {
  if (snapshotMode) return
  for (const pid of claudePids.keys()) if (!alive(pid)) claudePids.delete(pid)
  for (const pid of convs.keys()) if (!claudePids.has(pid)) convs.delete(pid)
  pickOwner()
  if (!claudePids.size && waitsForCodex()) return adoptCodex()
  if (hadSessions && !claudePids.size && !config.stay && !settingsWin) quit('sessions ended')
}
// A buddy opened from Codex stays when the Codex app closes: hidden, reading
// its chats, so the next $DA or /DA brings it up at once (activity 'summon')
// instead of waiting for the model to run the start script. Windows only:
// elsewhere it can't tell when Codex is in front, so it would never hide.
// Windows: any buddy waits like that once its sessions end (hidden unless
// "show in every app" is on), so $DA from ChatGPT Work or Chat, which can't
// start it from their sandbox, still finds it. It leaves only when told to.
function waitsForCodex() {
  return process.platform === 'win32' && !snapshotMode
}
// Follow the Codex app again once it runs (its codex.exe app-server).
let adopting = false
let adoptedAt = 0
function adoptCodex() {
  if (adopting || Date.now() - adoptedAt < 15000) return
  adopting = true
  adoptedAt = Date.now()
  execFile('tasklist', ['/FI', 'IMAGENAME eq codex.exe', '/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 10000 }, (_err, out) => {
    adopting = false
    if (quitting || claudePids.size) return
    const pids = [...String(out || '').matchAll(/^"codex\.exe","(\d+)"/gim)].map(m => Number(m[1])).slice(0, 4)
    if (pids.length) addPids(pids.map(p => `--claude-pid=${p}`))
  })
}
// $DA / /DA typed in a Codex chat (see waitsForCodex). The note tells the
// skill, which reads it, that DA is already here: no start script to run.
const SUMMONED = path.join(os.homedir(), '.da-plugin', 'summoned')
let codexHome = '' // Codex's data folder on this computer (set at start)
function summonFor(file) {
  if (quitting) return
  // called from Codex: from now on wait for Codex like a buddy opened there
  // (stays when Claude Code closes), see waitsForCodex. (From Antigravity: its
  // own start script, run on the same call, names the process to follow.)
  const fromCodex = /^rollout-/.test(path.basename(file))
  if (fromCodex && codexHome && !codexDirs.size) codexDirs.add(codexHome)
  let pid = -1
  for (const [p, c] of convs) if (c.key === file) pid = p
  setOwner(pid, file)
  summonedAt = Date.now()
  bringToCursorScreen()
  updateVisibility()
  writeSummoned(file)
  if (fromCodex && !claudePids.size) adoptCodex()
}
function writeSummoned(file) {
  for (const f of summonedNotes()) {
    try {
      fs.mkdirSync(path.dirname(f), { recursive: true })
      fs.writeFileSync(f, `${Date.now()} ${file}\n`)
    } catch {}
  }
}
// Where the note goes: ~/.da-plugin, and beside the check script in each copy
// of the plugin Codex installed (codex/.summoned). Codex's sandbox reads the
// plugin's own folder, but may not let the script into the user's home.
function summonedNotes() {
  const notes = [SUMMONED]
  const versions = codexHome && path.join(codexHome, 'plugins', 'cache', 'da-plugin', 'da-plugin')
  try {
    for (const v of fs.readdirSync(versions)) {
      const dir = path.join(versions, v, 'codex')
      if (fs.existsSync(path.join(dir, 'here.ps1'))) notes.push(path.join(dir, '.summoned'))
    }
  } catch {}
  return notes
}
function claudeInFront() {
  if (fgPid === process.pid) return true // the buddy itself
  // The Claude desktop app: only its Code page counts, not Chat or Cowork.
  // Only the agent DA was called from counts ('codex': the ChatGPT app's
  // Codex page; 'code': Claude's Code page or a terminal running Claude Code).
  if (fgTag === 'other') return false
  // (跟随范围 'all': every agent counts)
  const ours = agent => config.follow === 'all' || !ownerAgent || agent === ownerAgent
  if (fgTag === 'codex') return ours('codex')
  if (fgTag === 'code' || fgTag === '?') return ours('claude')
  for (const [pid, ids] of claudePids) if (ids.has(fgPid) && ours(agentOf(pid))) return true
  return false
}

function updateVisibility() {
  if (!live(win) || snapshotMode || quitting) return
  const show =
    config.stay ||
    process.platform !== 'win32' || // no way to tell what is in front there
    dragging ||
    !!settingsWin ||
    Date.now() - summonedAt < SUMMON_MS ||
    claudeInFront()
  if (show) {
    // Some apps (full-screen, games) push "topmost" windows down; reassert.
    if (!win.isAlwaysOnTop()) win.setAlwaysOnTop(true, 'floating')
    if (win.isVisible()) return
    win.webContents.send('pause', false)
    win.showInactive()
    // Back from hidden: start again from "let the mouse through", in step with
    // the page, which re-catches the mouse once the cursor is on the figure.
    passThrough(true)
    win.webContents.send('leave')
  } else if (win.isVisible()) {
    win.hide()
    win.webContents.send('pause', true)
  } else return
  if (process.env.WOBBLE_DEBUG) {
    fs.appendFileSync(process.env.WOBBLE_DEBUG, `${new Date().toISOString()} ${show ? 'shown' : 'hidden'} fg=${fgPid}:${fgTag} stay=${config.stay} pids=${[...claudePids.keys()]}
`)
  }
}

function applyMode() {
  // Windows: also watches for the $DA check script (foreground 'call'), so it
  // runs in either mode; in "stay on the desktop" its page tags are just unused.
  if (process.platform !== 'win32' || snapshotMode) foreground.stop()
  else foreground.start()
  updateVisibility()
}
// $DA's check script started (from Codex, ChatGPT Work or Chat): come up. A
// Codex chat already summoned DA as the message arrived: then nothing to do.
foreground.on('call', () => {
  if (quitting || Date.now() - summonedAt < 5000) return
  setAgent('codex') // called from the ChatGPT app (Codex, Work or Chat)
  summonedAt = Date.now()
  bringToCursorScreen()
  updateVisibility()
  writeSummoned('')
})
foreground.on('change', (pid, tag) => {
  fgPid = pid
  fgTag = tag
  updateVisibility()
})

function sizeFor(scale) {
  return { width: Math.round(BASE_W * scale), height: Math.round(BASE_H * scale) }
}

function cornerOf(display, size) {
  const wa = display.workArea
  const m = Math.round(Math.min(60, wa.width * 0.03))
  return { x: wa.x + wa.width - size.width - m, y: wa.y + wa.height - size.height - Math.round(m * 0.7) }
}
function defaultPosition(size) {
  return cornerOf(screen.getPrimaryDisplay(), size)
}

// A saved spot that no longer shows enough of the buddy (a screen unplugged,
// dragged off the edge) falls back to the bottom-right corner.
function onScreen(pos, size) {
  const wa = screen.getDisplayMatching({ ...pos, ...size }).workArea
  const visW = Math.min(pos.x + size.width, wa.x + wa.width) - Math.max(pos.x, wa.x)
  const visH = Math.min(pos.y + size.height, wa.y + wa.height) - Math.max(pos.y, wa.y)
  return visW >= size.width * 0.5 && visH >= size.height * 0.5
}

// After a move, a screen change or a resolution change: keep the buddy on a
// screen and no bigger than that screen allows.
function fitToScreen() {
  if (!live(win) || quitting) return
  let b = win.getBounds()
  // Scaled screens round the window size a pixel at a time; put it back exactly.
  b = { x: b.x, y: b.y, ...sizeFor(config.scale) }
  if (!onScreen(b, b)) {
    const size = sizeFor(clamp(config.scale, MIN_SCALE, maxScale()))
    b = { ...defaultPosition(size), ...size }
  }
  const max = maxScale(b)
  if (config.scale > max + 1e-6) {
    config.scale = max
    const size = sizeFor(max)
    const wa = displayOf(b).workArea
    b = {
      x: clamp(Math.round(b.x + b.width / 2 - size.width / 2), wa.x, wa.x + wa.width - size.width),
      y: clamp(b.y + b.height - size.height, wa.y, wa.y + wa.height - size.height),
      ...size,
    }
  }
  const cur = win.getBounds()
  // A pixel or two off is the screen's rounding, not a real change: leave it,
  // or every fix would trigger another 'moved' and another fix.
  const off = (a, c) => Math.abs(a - c) > 2
  if (b.x !== cur.x || b.y !== cur.y || off(b.width, cur.width) || off(b.height, cur.height)) win.setBounds(b)
  config.x = b.x
  config.y = b.y
  saveConfig()
  sendSettingsState()
}

function createWindow() {
  const saved = config.x == null ? null : { x: config.x, y: config.y, ...sizeFor(config.scale || 1) }
  if (!config.scale) config.scale = defaultScale(saved)
  config.scale = clamp(config.scale, MIN_SCALE, maxScale(saved))
  const size = sizeFor(config.scale)
  let pos = saved ? { x: config.x, y: config.y } : defaultPosition(size)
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
      sandbox: PAGE_SANDBOX,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  })
  win.setAlwaysOnTop(true, 'floating')
  passThrough(true)
  win.loadFile(path.join(__dirname, 'index.html'))
  win.on('moved', () => {
    if (!dragging) fitToScreen()
  })
  // Only "quit DA" in the settings closes it: not Alt+F4 while it has focus,
  // nor Windows closing windows of a busy app.
  win.on('close', e => {
    if (!quitting) e.preventDefault()
  })
  // Its page crashed or was killed (graphics driver, low memory): load it again.
  const w = win
  w.webContents.on('render-process-gone', (_e, d) => {
    note(`page gone ${d && d.reason}`)
    if (!quitting) setTimeout(() => live(w) && w.reload(), 1000)
  })
}

// "It needs your click": anything that waits for the person to press
// something (allow a tool, a hook's confirmation, a question, a dialog). A
// Claude Code session leaves .da-ask-<id> here, next to this file
// (hooks/register.tsx), until it goes on. DA then waits and knocks on the screen (level 7);
// still no click after half a minute, it bounces on the spot (level 8); after
// 100 seconds it gives up and falls asleep (level 9).
const ASK = 7
const ASK_BOUNCE = 8
const ASK_BOUNCE_MS = 30 * 1000
const ASK_SLEEP = 9
const ASK_SLEEP_MS = 100 * 1000
const ASK_SHOW_MS = 1000 // calls allowed on their own pass within this: no knock
const ASK_STALE_MS = 30 * 60 * 1000 // left by a session that is gone
let asking = 0 // 0, or the level the oldest open ask has reached
const askLevel = age => (age < ASK_SHOW_MS ? 0 : age >= ASK_SLEEP_MS ? ASK_SLEEP : age >= ASK_BOUNCE_MS ? ASK_BOUNCE : ASK)
const ASK_SHARED = path.join(os.homedir(), '.da-plugin', 'ask')
const CLAUDE_CACHE = path.join(os.homedir(), '.claude', 'plugins', 'cache', 'da-plugin', 'da-plugin')
function checkAsk() {
  // Here, and beside here: after an update the sessions write into the new
  // version's folder (plugins/cache/<market>/<plugin>/<version>/app) while
  // this buddy may still be running from the old one.
  // Codex sessions write theirs to ~/.da-plugin/ask (codex/hook.*), so any
  // copy of the buddy (Claude Code's or Codex's) sees them.
  // Claude Code sessions that started before this buddy did (it was started
  // from Codex, or restarted) never named their folder: look in Claude Code's
  // usual plugin folder too.
  let dirs = [__dirname, ASK_SHARED, ...askDirs]
  for (const versions of [path.join(__dirname, '..', '..'), CLAUDE_CACHE]) {
    try {
      dirs = dirs.concat(fs.readdirSync(versions).map(v => path.join(versions, v, 'app')))
    } catch {}
  }
  dirs = [...new Set(dirs.map(d => path.resolve(d)))]
  const now = Date.now()
  let on = 0
  for (const d of dirs) {
    let names = []
    try {
      names = fs.readdirSync(d).filter(f => f.startsWith('.da-ask-'))
    } catch {
      continue
    }
    for (const f of names) {
      // another agent's prompt: not DA's to knock for (left for its own DA)
      const kind = f.startsWith('.da-ask-codex-') ? 'codex' : f.startsWith('.da-ask-dsh-') ? 'dsh' : 'claude'
      if (ownerAgent && kind !== ownerAgent && config.follow !== 'all') continue
      const onlyOne = config.follow === 'one' // 跟随范围: otherwise any conversation's Allow knocks
      const p = path.join(d, f)
      try {
        const age = now - fs.statSync(p).mtimeMs
        const pidText = fs.readFileSync(p, 'utf8').split(' ')[1]
        const pid = Number(pidText) // the asking Claude Code (or DeepSeek Harness)
        if (age > ASK_STALE_MS || (pid > 0 && !alive(pid))) fs.unlinkSync(p)
        // another conversation of the same agent, in its own process: not this one's
        else if (onlyOne && kind !== 'codex' && ownerPid > 0 && pid > 0 && pid !== ownerPid) continue
        // DeepSeek Harness runs all its conversations in one process: its flags
        // name the conversation (.da-ask-dsh-<session>-<ask>)
        else if (onlyOne && kind === 'dsh' && ownerKey && !f.startsWith('.da-ask-dsh-' + path.basename(ownerKey).replace(/\.jsonl$/, '').replace(/[^A-Za-z0-9_-]/g, '') + '-')) continue
        else on = Math.max(on, askLevel(age))
      } catch {}
    }
  }
  // A question to the person, or a Codex command waiting for Allow, seen in
  // the followed conversation's transcript (needs no hook): the same steps.
  if (activity && activity.waitingSince) on = Math.max(on, askLevel(now - activity.waitingSince))
  if (on !== asking) {
    if (process.env.WOBBLE_DEBUG) fs.appendFileSync(process.env.WOBBLE_DEBUG, `${new Date().toISOString()} ask ${on}\n`)
    asking = on
    sendLevel()
  }
}

function sendLevel() {
  if (!live(win)) return
  const lv = config.manualLevel ?? (asking || liveLevel)
  win.webContents.send('level', lv)
}

function sendFx() {
  if (live(win)) win.webContents.send('fx', config.fx)
}

app.whenReady().then(() => {
  if (process.platform === 'darwin' && app.dock) app.dock.hide() // a buddy, not an app in the Dock
  addPids(process.argv)
  createWindow()
  activity = new Activity()
  activity.on('level', lv => {
    if (process.env.WOBBLE_DEBUG) fs.appendFileSync(process.env.WOBBLE_DEBUG, `${new Date().toISOString()} level ${lv}
`)
    liveLevel = lv
    sendLevel()
  })
  activity.on('summon', summonFor)
  activity.start()
  for (const d of claudeDirs) activity.addRoot(path.join(d, 'projects'))
  for (const d of codexDirs) activity.addRoot(path.join(d, 'sessions'))
  // Codex on this computer: read its chats too, whoever opened DA, so $DA or
  // /DA there brings it up at once and its Allow prompts knock. (Not added to
  // codexDirs: a buddy Claude Code opened still leaves with Claude Code.)
  codexHome = process.env.CODEX_HOME || path.join(os.homedir(), '.codex')
  if (!snapshotMode && !codexDirs.has(codexHome) && fs.existsSync(path.join(codexHome, 'sessions'))) activity.addRoot(path.join(codexHome, 'sessions'))
  // Antigravity on this computer (the app, the agy CLI, the IDE): read its
  // conversations too, so /da there brings DA up at once.
  if (!snapshotMode) {
    for (const d of ['antigravity', 'antigravity-cli', 'antigravity-ide']) {
      const brain = path.join(os.homedir(), '.gemini', d, 'brain')
      if (fs.existsSync(brain)) activity.addRoot(brain)
    }
  }
  activity.setOwner(ownerKey)
  activity.setAgent(ownerAgent)
  activity.setFollow(config.follow)
  applyMode()
  timers.push(setInterval(updateVisibility, 1000), setInterval(checkPids, PID_CHECK_MS), setInterval(checkAsk, 300))
  if (!snapshotMode) {
    beat()
    timers.push(setInterval(beat, BEAT_MS), setInterval(checkCalls, 150))
  }
  // A screen plugged in or out, or its resolution / scaling changed.
  for (const ev of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(ev, () => setTimeout(fitToScreen, 300))
  app.on('before-quit', () => {
    quitting = true
    try {
      fs.unlinkSync(ALIVE)
    } catch {}
    // gone: the $DA skill must not take an earlier call's note for "DA is here"
    for (const f of summonedNotes()) {
      try {
        fs.unlinkSync(f)
      } catch {}
    }
    flushConfig()
    for (const t of timers) clearInterval(t)
    activity.stop()
    foreground.stop()
  })
  win.webContents.on('did-finish-load', () => {
    win.webContents.send('pause', !win.isVisible() && !snapshotMode)
    sendFx()
    sendLevel()
    // WOBBLE_DEMO=busy|wait|idle: play that 试晃 group on start (for checking it by eye).
    if (process.env.WOBBLE_DEMO) setTimeout(() => runTry(process.env.WOBBLE_DEMO, null), 1500)
  })

  // Self-check: WOBBLE_SNAPSHOT=<dir> saves frames at each level, then quits.
  const snapDir = process.env.WOBBLE_SNAPSHOT
  if (snapDir) {
    if (process.env.WOBBLE_FX) config.fx = { ...config.fx, ...JSON.parse(process.env.WOBBLE_FX) }
    fs.mkdirSync(snapDir, { recursive: true })
    win.webContents.on('console-message', (_e, _lvl, msg) => fs.appendFileSync(path.join(snapDir, 'console.txt'), msg + '\n'))
    const shots = [[0, 0], [0, 1], [4, 2], [4, 3], [5, 4], [5, 7], [5, 8], [6, 5], [6, 6]]
    let k = 0
    const next = () => {
      if (k >= shots.length) {
        return snapZoom().then(snapSettings).catch(e => {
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
    // Zoom hard in and out (and hop between screens), then check each frame:
    // the model must fill the window, not sit squashed in a corner.
    const snapZoom = async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms))
      const displays = screen.getAllDisplays()
      for (let r = 0; r < 10; r++) {
        if (r === 5 && displays.length > 1) {
          const wa = displays[1].workArea
          win.setBounds({ x: wa.x + 200, y: wa.y + 200, ...sizeFor(config.scale) })
          fitToScreen()
        }
        for (let i = 0; i < 6; i++) {
          setScale(config.scale * (Math.random() < 0.5 ? 1.08 : 1 / 1.08) ** (1 + (i % 3)))
          await wait(15)
        }
        if (r % 3 === 0) setScale(r % 2 ? MIN_SCALE : 99) // the limits
        await wait(450)
        const img = await win.webContents.capturePage()
        const b = win.getBounds()
        fs.writeFileSync(path.join(snapDir, `zoom${r}_${b.width}x${b.height}.png`), img.toPNG())
      }
    }
    const snapSettings = async () => {
      openSettings()
      const sw = settingsWin
      await new Promise(r => sw.webContents.once('did-finish-load', r))
      await new Promise(r => setTimeout(r, 600))
      const pages = [['home', ''], ['show', "go('show')"], ['size', "stack.length=1;go('size')"], ['about', "stack.length=1;go('about')"], ['try', "stack.length=1;go('try')"], ['follow', "stack.length=1;go('follow')"], ['follow_all', "document.querySelectorAll('.row')[2].click()"]]
      for (const [name, js] of pages) {
        if (js) await sw.webContents.executeJavaScript(js)
        await new Promise(r => setTimeout(r, 250))
        const img = await sw.webContents.capturePage()
        fs.writeFileSync(path.join(snapDir, `settings_${name}.png`), img.toPNG())
      }
      // 试晃: one idle act alone, then a whole group; the buddy and the page while each plays.
      for (const [group, only, at, name] of [['idle', 0, 2500, 'hum'], ['idle', 1, 3200, 'gum'], ['busy', null, 6200, 'busy']]) {
        runTry(group, only)
        await new Promise(r => setTimeout(r, at))
        await sw.webContents.executeJavaScript(`page.scrollTop = ${group === 'idle' ? 1e4 : 0}`)
        await new Promise(r => setTimeout(r, 100))
        fs.writeFileSync(path.join(snapDir, `try_${name}.png`), (await win.webContents.capturePage()).toPNG())
        fs.writeFileSync(path.join(snapDir, `try_${name}_page.png`), (await sw.webContents.capturePage()).toPNG())
      }
      stopTry()
      fs.appendFileSync(path.join(snapDir, 'console.txt'), `TRY stopped=${trying === null} manual=${config.manualLevel}\n`)
      // 大小: type a number, too big then in range; and ＋ at the top.
      await sw.webContents.executeJavaScript("stack.length=1;go('size')")
      for (const typed of ['40', '15', 'abc']) {
        await sw.webContents.executeJavaScript(`{const i=document.querySelector('input');i.value='${typed}';i.dispatchEvent(new Event('change'))}`)
        await new Promise(r => setTimeout(r, 300))
        const shown = await sw.webContents.executeJavaScript("document.querySelector('input').value")
        fs.appendFileSync(path.join(snapDir, 'console.txt'), `SHARE typed=${typed} shown=${shown} share=${shareOf(config.scale, here()).toFixed(2)} max=${MAX_SHARE * 100}\n`)
        fs.writeFileSync(path.join(snapDir, `settings_size_${typed}.png`), (await sw.webContents.capturePage()).toPNG())
        if (typed === '40') {
          // the figure at the top size: measured later against the window and screen heights logged here
          fs.writeFileSync(path.join(snapDir, 'size_max.png'), (await win.webContents.capturePage()).toPNG())
          fs.appendFileSync(path.join(snapDir, 'console.txt'), `SIZEMAX win=${win.getBounds().height} screen=${displayOf(win.getBounds()).bounds.height}\n`)
        }
      }
      // 30% on every screen: put the buddy on each one, size it there, and log what to measure.
      for (const [i, d] of screen.getAllDisplays().entries()) {
        win.setBounds({ x: d.workArea.x + 100, y: d.workArea.y + 50, ...sizeFor(1) })
        await new Promise(r => setTimeout(r, 300))
        setScale(scaleOf(30, win.getBounds()))
        await new Promise(r => setTimeout(r, 600))
        fs.writeFileSync(path.join(snapDir, `size30_screen${i}.png`), (await win.webContents.capturePage()).toPNG())
        fs.appendFileSync(path.join(snapDir, 'console.txt'), `SIZE30 screen${i} win=${win.getBounds().height} screen=${d.bounds.height} zoom=${d.scaleFactor}\n`)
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

app.on('window-all-closed', () => {
  // the buddy's own window went anyway: open it again rather than leave
  if (quitting || snapshotMode) return quit('window closed')
  note('window closed: opening it again')
  createWindow()
  win.webContents.on('did-finish-load', () => {
    sendFx()
    sendLevel()
    updateVisibility()
  })
})
// /DA, $DA or the shortcut launches us again, and so does a new conversation
// checking in (--if-running).
app.on('second-instance', (_e, argv, _cwd, data) => {
  if (quitting) return // already leaving (handing over, or the last session ended)
  if (data && newer(data.version, app.getVersion()) && handOver(data)) return
  called(argv)
})
function called(argv) {
  addPids(argv)
  // A conversation that merely started (no --summon: --if-running, or an older
  // copy's session start) joins the ones DA follows, but brings nothing up.
  const quiet = argv.includes('--if-running') || (!argv.includes('--summon') && argv.some(a => /^--(claude-pid|session)=/.test(a)))
  if (!quiet) {
    summonedAt = Date.now()
    bringToCursorScreen()
  }
  updateVisibility()
}

// The quick way in: a Claude Code session of this same copy sees DA alive
// (.da-alive, beside this file, fresh) and leaves its launch arguments in a
// .da-call-* file instead of starting a second process (~0.8 s on Windows).
const BEAT_MS = 2000
const ALIVE = path.join(__dirname, '.da-alive')
function beat() {
  try {
    fs.writeFileSync(ALIVE, `${Date.now()} ${process.pid}\n`)
  } catch {}
}
function checkCalls() {
  if (quitting) return
  let names = []
  try {
    names = fs.readdirSync(__dirname).filter(f => f.startsWith('.da-call-'))
  } catch {
    return
  }
  for (const f of names) {
    const p = path.join(__dirname, f)
    let text = ''
    try {
      text = fs.readFileSync(p, 'utf8')
      fs.unlinkSync(p)
    } catch {
      continue
    }
    const argv = text.split(/\r?\n/).filter(Boolean)
    if (argv.length) called(argv)
  }
}

function newer(a, b) {
  const x = String(a || '').split('.').map(Number)
  const y = String(b || '').split('.').map(Number)
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0)
  return false
}
// Start the newer buddy (it waits for this process to exit), passing on every
// session we know, then leave. Settings and position are in the shared config.
function handOver(data) {
  if (!data.exe || !data.app || !fs.existsSync(data.exe)) return false
  try {
    const pids = [...claudePids.keys()].map(p => `--claude-pid=${p}`).concat(
      [...claudeDirs].map(d => `--claude-dir=${d}`),
      [...codexDirs].map(d => `--codex-home=${d}`),
      [...askDirs].map(d => `--ask-dir=${d}`),
      [...convs].map(([p, c]) => `--conv=${p}=${c.key}`),
      ownerPid ? [`--owner=${ownerPid}`] : [],
      ownerPid === -1 && ownerKey ? [`--owner-key=${ownerKey}`] : [],
    )
    // The new launch's own arguments first: its --session goes with its pid.
    const args = [data.app, ...new Set([...(data.argv || []), ...pids]), `--after-pid=${process.pid}`]
    spawn(data.exe, args, { detached: true, stdio: 'ignore', windowsHide: false }).unref()
  } catch {
    return false
  }
  flushConfig()
  quit(`handover to ${data.version} ${data.app}`)
  return true
}

// Summoned while sitting on another screen (or too small to notice): come to
// the screen the mouse is on, so "I can't see it" never means "it's elsewhere".
function bringToCursorScreen() {
  if (!live(win)) return
  const here = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const b = win.getBounds()
  if (screen.getDisplayMatching(b).id === here.id && onScreen(b, b)) return
  const size = sizeFor(clamp(config.scale, MIN_SCALE, maxScale(here.workArea)))
  win.setBounds({ ...cornerOf(here, size), ...size })
  fitToScreen()
}

// ---- the window's empty corners let the mouse through ---------------------------
// Clicks pass to whatever is behind the window, while mouse moves are still
// forwarded to the renderer; it says (hover) when the cursor is on the drawn
// figure, and only then does the window take the mouse. Linux can't forward
// moves, so there the whole window keeps taking it, as before.
const canPassThrough = process.platform === 'win32' || process.platform === 'darwin'
let catching = true // the window takes the mouse (until passThrough says otherwise)
function passThrough(on) {
  if (!canPassThrough || !live(win) || snapshotMode) return
  win.setIgnoreMouseEvents(on, { forward: true })
  catching = !on
}
ipcMain.on('hover', (_, on) => {
  if (process.env.WOBBLE_DEBUG) fs.appendFileSync(process.env.WOBBLE_DEBUG, `${new Date().toISOString()} hover ${on}\n`)
  if (!dragging) passThrough(!on)
})
// The page isn't always told when the cursor leaves the window quickly: check
// here too, and let go of the mouse once the cursor is outside.
setInterval(() => {
  if (!catching || dragging || !canPassThrough || !live(win)) return
  const p = screen.getCursorScreenPoint()
  const b = win.getBounds()
  if (p.x < b.x || p.y < b.y || p.x >= b.x + b.width || p.y >= b.y + b.height) {
    passThrough(true)
    win.webContents.send('leave')
  }
}, 250)

// ---- dragging: the renderer reports screen coordinates -------------------------
let drag = null
ipcMain.on('drag-start', (_, p) => {
  if (!live(win)) return
  dragging = true
  const [x, y] = win.getPosition()
  drag = { dx: p.x - x, dy: p.y - y, size: sizeFor(config.scale) }
})
ipcMain.on('drag-move', (_, p) => {
  if (!live(win)) return
  if (!drag) return
  // setBounds with the size pinned: on scaled (125%, 150%) screens setPosition
  // rounds the size up by a pixel on every move, so a long drag made it grow.
  win.setBounds({ x: Math.round(p.x - drag.dx), y: Math.round(p.y - drag.dy), ...drag.size })
})
ipcMain.on('drag-end', () => {
  drag = null
  dragging = false
  fitToScreen() // dropped on another screen: fit that screen
})

// ---- zoom: wheel, anchored at the bottom centre --------------------------------
function setScale(next) {
  if (!live(win)) return
  const b = win.getBounds()
  const scale = clamp(next, MIN_SCALE, maxScale(b))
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
// 试晃: a few states, in groups, to watch without running a task: a whole
// group in order, or one state alone. A caption on the buddy says which one it
// is; pressing the same thing again stops it.
// A step: [level, caption, ms, idle act to start (level 0 only)].
const TRY = [
  {
    id: 'busy',
    title: 'AI 干活时',
    steps: [
      [3, '很忙 · 甩汗', 5000],
      [4, '超忙 · 吐舌头', 6000],
    ],
  },
  {
    id: 'wait',
    title: 'AI 等你时',
    steps: [
      [5, '等你回复 · 歪头', 4000],
      [7, '等你点允许 · 敲玻璃', 6000],
      [8, '还不点 · 急得直跳', 6000],
      [9, '等太久 · 睡着了', 8000],
    ],
  },
  {
    id: 'idle',
    title: '闲着没事时',
    steps: [
      [0, '哼小曲', 6000, 'hum'],
      [0, '吹泡泡糖', 5500, 'gum'],
    ],
  },
]
let trying = null // { group, only (one step's index, or null: the whole group), order, k, timer }
function sendTry() {
  const g = trying && TRY.find(x => x.id === trying.group)
  const step = g && g.steps[trying.order[trying.k]]
  const text = !step ? '' : trying.order.length > 1 ? `${step[1]}（${trying.k + 1}/${trying.order.length}）` : step[1]
  if (live(win)) win.webContents.send('demo', text)
  sendSettingsState()
}
function stopTry() {
  if (!trying) return
  clearTimeout(trying.timer)
  trying = null
  config.manualLevel = null
  sendLevel()
  sendTry()
}
function runTry(group, only) {
  if (!Number.isInteger(only)) only = null
  const g = TRY.find(x => x.id === group)
  if (!g || (only !== null && !g.steps[only])) return
  const again = !!trying && trying.group === group && trying.only === only
  stopTry()
  if (again) return
  trying = { group, only, order: only === null ? g.steps.map((_, i) => i) : [only], k: -1, timer: null }
  const step = () => {
    if (!trying) return
    trying.k++
    if (trying.k >= trying.order.length) return stopTry()
    const [lv, , ms, act] = g.steps[trying.order[trying.k]]
    config.manualLevel = lv
    sendLevel()
    if (act && live(win)) win.webContents.send('act', act)
    sendTry()
    trying.timer = setTimeout(step, ms)
  }
  step()
}

const here = () => (live(win) ? win.getBounds() : undefined)
function sendSettingsState() {
  if (!live(settingsWin)) return
  settingsWin.webContents.send('settings:state', {
    fx: config.fx,
    share: Math.round(shareOf(config.scale, here())),
    shareMin: Math.ceil(shareOf(MIN_SCALE, here()) - 1e-6),
    shareMax: Math.floor(shareOf(maxScale(here()), here()) + 1e-6),
    tryGroups: TRY.map(g => ({ id: g.id, title: g.title, steps: g.steps.map(x => x[1]) })),
    trying: trying && { group: trying.group, only: trying.only, step: trying.order[trying.k] },
    stay: config.stay,
    follow: config.follow,
    canFollow: process.platform === 'win32',
  })
}

function openSettings() {
  if (!live(win)) return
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
      sandbox: PAGE_SANDBOX,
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
// ＋／－: one point of the screen's height; a typed number: that many (clamped by setScale).
ipcMain.on('settings:scale', (_, dir) => setScale(scaleOf(Math.round(shareOf(config.scale, here())) + (dir > 0 ? 1 : -1), here())))
ipcMain.on('settings:share', (_, share) => {
  const n = Number(share)
  if (!Number.isFinite(n) || n <= 0) return sendSettingsState() // put the shown number back
  setScale(scaleOf(n, here()))
  sendSettingsState() // also when clamped to where it already was
})
ipcMain.on('settings:home', () => {
  if (!live(win)) return
  const here = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const size = sizeFor(clamp(config.scale, MIN_SCALE, maxScale(here.workArea)))
  win.setBounds({ ...cornerOf(here, size), ...size })
  fitToScreen()
})
ipcMain.on('settings:stay', (_, on) => {
  config.stay = !!on
  saveConfig()
  applyMode()
  sendSettingsState()
})
ipcMain.on('settings:follow', (_, mode) => {
  if (!FOLLOW.includes(mode)) return
  config.follow = mode
  saveConfig()
  activity?.setFollow(mode)
  checkAsk()
  sendSettingsState()
})
ipcMain.on('settings:try', (_, group, only) => runTry(group, only))
ipcMain.on('settings:quit', () => quit('settings'))
ipcMain.on('settings:close', () => settingsWin && settingsWin.close())

// DA plugin for DeepSeek Harness: /da opens the Live2D desktop buddy (../app)
// and makes this conversation the one it follows. Nothing opens uncalled.
//
// The buddy already reads Claude Code transcripts to know how busy the agent
// is, and ~/.da-plugin/ask/.da-ask-* files to know when someone must click
// Allow. So this plugin writes both, from DeepSeek Harness's own session
// events, and the buddy needs no change:
//   ~/.da-plugin/dsh/projects/<session id>.jsonl   (a tiny Claude-style log:
//       prompts, tool calls and results, replies, the end of each turn)
//   ~/.da-plugin/ask/.da-ask-dsh-<session>-<ask>   (while an approval waits)
// The log only names tools; no prompt text, arguments or output go in it.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const HERE_DIR = path.dirname(fileURLToPath(import.meta.url))
const APP = path.join(HERE_DIR, '..', 'app')
const DA_HOME = path.join(os.homedir(), '.da-plugin')
const LOG_ROOT = path.join(DA_HOME, 'dsh') // passed to the buddy as --claude-dir
const LOG_DIR = path.join(LOG_ROOT, 'projects')
const ASK_DIR = path.join(DA_HOME, 'ask')
const KEEP_MS = 2 * 24 * 60 * 60 * 1000 // logs of conversations idle this long are removed
const MAX_LOG = 256 * 1024 // a log past this starts over (the buddy only reads new lines)
const HERE = 'DA 来了：左键拖动，滚轮缩放，右键或齿轮打开设置。'

const WIN = process.platform === 'win32'
function electronPath() {
  const dist = path.join(APP, 'node_modules', 'electron', 'dist')
  if (WIN) return path.join(dist, 'electron.exe')
  if (process.platform === 'darwin') return path.join(dist, 'Electron.app', 'Contents', 'MacOS', 'Electron')
  return path.join(dist, 'electron')
}
const ready = () => fs.existsSync(electronPath()) && fs.existsSync(path.join(APP, 'vendor', 'live2dcubismcore.min.js'))
const safe = s => String(s).replace(/[^A-Za-z0-9_-]/g, '')
const logFile = sid => path.join(LOG_DIR, `${safe(sid)}.jsonl`)

// DeepSeek Harness tool names, in the words the buddy weighs them by
// (changing things counts more than reading; a question to the person waits).
function toolName(name = '') {
  const n = String(name).toLowerCase()
  if (/ask[_-]?user|user[_-]?question/.test(n)) return 'AskUserQuestion'
  if (/pwsh|powershell/.test(n)) return 'PowerShell'
  if (/bash|shell|terminal|exec/.test(n)) return 'Bash'
  if (/str[_-]?replace|write|edit|patch|create|delete|move/.test(n)) return 'Edit'
  if (/subagent|agent|team|task/.test(n)) return 'Agent'
  if (/read|search|grep|glob|list|^ls|fetch|web|query|find/.test(n)) return 'Read'
  return name || 'Tool'
}

function write(sid, line) {
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true })
    const f = logFile(sid)
    let size = 0
    try {
      size = fs.statSync(f).size
    } catch {}
    if (size > MAX_LOG) fs.writeFileSync(f, '')
    fs.appendFileSync(f, JSON.stringify(line) + '\n')
  } catch {}
}
const user = content => ({ type: 'user', message: { role: 'user', content } })
const assistant = (content, stop) => ({ type: 'assistant', message: { role: 'assistant', content, ...(stop ? { stop_reason: stop } : {}) } })

// ---- approvals ----------------------------------------------------------------
const asks = new Map() // session id -> Set of ask ids
const askFile = (sid, id) => path.join(ASK_DIR, `.da-ask-dsh-${safe(sid)}-${safe(id)}`)
function ask(sid, id) {
  try {
    fs.mkdirSync(ASK_DIR, { recursive: true })
    // with this process's pid: a Harness closed mid-ask leaves no knock behind
    fs.writeFileSync(askFile(sid, id), `${Date.now()} ${process.pid}`)
    if (!asks.has(sid)) asks.set(sid, new Set())
    asks.get(sid).add(String(id))
  } catch {}
}
function unask(sid, id) {
  const set = asks.get(sid)
  if (!set) return
  for (const k of id === undefined ? [...set] : [String(id)]) {
    set.delete(k)
    try {
      fs.unlinkSync(askFile(sid, k))
    } catch {}
  }
  if (!set.size) asks.delete(sid)
}

function onEvent(session, event) {
  if (!session || !event || !ready()) return // DA not set up yet: nothing to tell
  const sid = session.id
  const d = event.data || {}
  switch (event.type) {
    case 'user/message':
    case 'turn/start':
      write(sid, user('…'))
      break
    case 'tool/call':
      if (d.callId) write(sid, assistant([{ type: 'tool_use', id: String(d.callId), name: toolName(d.name) }]))
      break
    case 'tool/result': {
      const id = d.message && (d.message.toolCallId || (d.message.source && d.message.source.callId))
      if (id) write(sid, user([{ type: 'tool_result', tool_use_id: String(id) }]))
      break
    }
    case 'assistant/message':
      write(sid, assistant([{ type: 'text', text: '' }]))
      break
    case 'approval/asked':
      if (d.id) ask(sid, d.id)
      break
    case 'approval/decided':
      if (d.id) unask(sid, d.id)
      break
    case 'turn/end': {
      unask(sid)
      const kind = d.reason && d.reason.kind
      // a finished turn may get a little celebration; a stopped one does not
      write(sid, kind === 'completed' ? assistant([], 'end_turn') : user([{ type: 'text', text: '[Request interrupted by user]' }]))
      break
    }
  }
}

function prune() {
  const now = Date.now()
  for (const [dir, test] of [
    [LOG_DIR, n => n.endsWith('.jsonl')],
    [ASK_DIR, n => n.startsWith('.da-ask-dsh-')],
  ]) {
    let names = []
    try {
      names = fs.readdirSync(dir)
    } catch {
      continue
    }
    for (const n of names) {
      if (!test(n)) continue
      const p = path.join(dir, n)
      try {
        const age = now - fs.statSync(p).mtimeMs
        // ask flags from an earlier run of the Harness are over
        if (n.startsWith('.da-ask-dsh-') || age > KEEP_MS) fs.unlinkSync(p)
      } catch {}
    }
  }
}

// ---- opening the buddy ------------------------------------------------------------
// The Harness runs plugins in Electron-as-Node (ELECTRON_RUN_AS_NODE): left in
// place, DA's own Electron would start as plain Node and exit at once.
function cleanEnv() {
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  delete env.ELECTRON_NO_ATTACH_CONSOLE
  return env
}
let setupSince = 0
function setup() {
  const lock = path.join(APP, '.setup-lock')
  let since = 0
  try {
    since = Number(fs.readFileSync(lock, 'utf8')) || 0
  } catch {}
  if (Date.now() - since < 10 * 60 * 1000 || Date.now() - setupSince < 10 * 60 * 1000) return false
  setupSince = Date.now()
  try {
    fs.writeFileSync(lock, String(Date.now()))
  } catch {}
  return new Promise(resolve => {
    const argv = WIN
      ? ['powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(APP, 'scripts', 'setup.ps1')]]
      : ['/bin/sh', [path.join(APP, 'scripts', 'setup.sh')]]
    const p = spawn(argv[0], argv[1], { cwd: APP, windowsHide: true, stdio: 'ignore', env: cleanEnv() })
    const done = ok => {
      setupSince = 0
      try {
        fs.writeFileSync(lock, '0')
      } catch {}
      resolve(ok)
    }
    p.on('error', () => done(false))
    p.on('exit', code => done(code === 0))
  })
}

function launch(sid) {
  const args = [`--claude-pid=${process.pid}`, `--claude-dir=${LOG_ROOT}`, `--session=${logFile(sid)}`, '--summon']
  // DA already running from this copy (it beats every 2 s): hand it the
  // arguments in a file it picks up at once.
  try {
    const beat = Number(fs.readFileSync(path.join(APP, '.da-alive'), 'utf8').split(' ')[0]) || 0
    if (Date.now() - beat < 5000) {
      fs.writeFileSync(path.join(APP, `.da-call-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`), args.join('\n') + '\n')
      return
    }
  } catch {}
  const opts = { cwd: APP, detached: true, stdio: 'ignore', windowsHide: true, env: cleanEnv() }
  if (WIN) {
    const p = spawn('wscript.exe', ['//nologo', path.join(APP, 'launch.vbs'), ...args], opts)
    p.on('error', () => {
      // Windows Script Host switched off: launch.ps1 does the same
      spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(APP, 'launch.ps1'), ...args], opts).unref()
    })
    p.unref()
  } else spawn(electronPath(), [APP, ...args], opts).unref()
}

export function apply(ctx) {
  prune()
  ctx.on('session/event', (session, event) => {
    try {
      onEvent(session, event)
    } catch {}
  })
  ctx.on('session/disposed', session => {
    if (session) unask(session.id)
  })
  ctx.effect(() => () => {
    for (const sid of [...asks.keys()]) unask(sid)
  })

  ctx.inject(['commands'], ctx => {
    ctx.commands.register({
      name: 'da',
      description: '把 DA（奥德刚）叫出来',
      handler: async ({ agent }) => {
        const sid = agent && agent.session && agent.session.id
        if (!sid) return { kind: 'error', text: 'DA 没找到这个对话。' }
        if (!ready()) {
          const p = setup()
          if (!p) return { kind: 'success', text: 'DA 正在安装，装好后再输入 /da。' }
          // first time: ~100 MB; come up on our own when it is there
          p.then(ok => ok && ready() && launch(sid))
          return { kind: 'success', text: 'DA 第一次启动：正在下载需要的组件（约 100 MB），1～3 分钟，装好会自己出来。' }
        }
        // the log DA follows from now on (created empty: no turn starts here)
        try {
          fs.mkdirSync(LOG_DIR, { recursive: true })
          fs.closeSync(fs.openSync(logFile(sid), 'a'))
        } catch {}
        launch(sid)
        return { kind: 'success', text: HERE }
      },
    })
  })
}

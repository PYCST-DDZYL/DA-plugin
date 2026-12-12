// DA plugin: /DA opens the Live2D desktop buddy (../app). A Claude Code
// session that merely starts never opens it: it only tells a buddy that is
// already out that it is there. The first /DA installs what the buddy needs
// (Electron and Live2D Cubism Core) with the system's own tools: PowerShell on
// Windows (app/scripts/setup.ps1), sh + curl on macOS and Linux (app/scripts/setup.sh).
import type { EngineInterface, Register } from 'claude-code'

type Os = 'windows' | 'macos' | 'linux'

async function os($: EngineInterface): Promise<Os> {
  const { platform } = await $.session.info()
  if (platform === 'windows') return 'windows'
  if (platform === 'macos') return 'macos'
  return 'linux' // linux, wsl
}

function electronPath(app: string, o: Os): string {
  const dist = `${app}/node_modules/electron/dist`
  if (o === 'windows') return `${dist}/electron.exe`
  if (o === 'macos') return `${dist}/Electron.app/Contents/MacOS/Electron`
  return `${dist}/electron`
}

async function ready($: EngineInterface, app: string, o: Os): Promise<boolean> {
  return (await $.fs.exists(electronPath(app, o))) && (await $.fs.exists(`${app}/vendor/live2dcubismcore.min.js`))
}

// Several sessions may start at once; only one runs the setup.
async function setup($: EngineInterface, app: string, o: Os): Promise<string | undefined> {
  const lock = `${app}/.setup-lock`
  if (await $.fs.exists(lock)) {
    const since = Number(await $.fs.read(lock)) || 0
    if (Date.now() - since < 10 * 60 * 1000) return 'DA 正在另一个对话里安装，装好后输入 /DA 叫它出来。'
  }
  await $.fs.write(lock, String(Date.now()))
  $.ui.toast('DA 第一次启动：正在下载需要的组件（约 100MB），1～3 分钟，装好会自己出来。')
  try {
    const argv =
      o === 'windows'
        ? ['powershell.exe', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', `${app}/scripts/setup.ps1`]
        : ['/bin/sh', `${app}/scripts/setup.sh`]
    const r = await $.process.run(argv, { cwd: app, timeoutMs: 10 * 60 * 1000 })
    if (r.exitCode !== 0) {
      const lines = `${r.stdout || ''}\n${r.stderr || ''}`.trim().split(/\r?\n/)
      const why = lines.filter(l => l.includes('ERROR')).pop() || lines.slice(-2).join(' ')
      return `DA 安装失败：${why.slice(0, 400)}`
    }
    return undefined
  } catch (e) {
    return `DA 安装失败：${String(e).slice(0, 300)}（输入 /DA 重试）`
  } finally {
    await $.fs.write(lock, '0').catch(() => {})
  }
}

// summon: /DA, which brings DA up and makes this conversation the one it
// follows. A session that just starts only tells a DA that is already out it
// is there (--if-running: the buddy exits at once if none is), and sets
// nothing up: DA never comes up uncalled.
async function launch($: EngineInterface, summon = false): Promise<string | undefined> {
  const app = `${$.plugin.root}/app`
  const o = await os($)
  if (!(await ready($, app, o))) {
    if (!summon) return undefined
    const err = await setup($, app, o)
    if (err) return err
  }
  const env = await $.process.hookEnv()
  const pid = env.CLAUDE_PID ? [`--claude-pid=${env.CLAUDE_PID}`] : []
  // A session with its own config folder writes its transcripts there.
  if (env.CLAUDE_CONFIG_DIR) pid.push(`--claude-dir=${env.CLAUDE_CONFIG_DIR}`)
  // Which conversation this is: its transcript (DA follows one at a time).
  const transcript = await $.session
    .info()
    .then(i => i.transcriptPath)
    .catch(() => '')
  if (transcript && env.CLAUDE_PID) pid.push(`--session=${transcript}`)
  // where this session's "needs your click" flags go (claudeDir): a buddy
  // started from another copy (Codex's) looks there too
  pid.push(`--ask-dir=${app}`)
  pid.push(summon ? '--summon' : '--if-running')
  // DA already running from this copy (it beats every 2 s): hand it the
  // arguments in a file it picks up within 0.15 s, instead of starting a
  // second process that only passes them on.
  const beat = Number((await $.fs.read(`${app}/.da-alive`).catch(() => '')).split(' ')[0]) || 0
  const now = await $.clock.now().catch(() => Date.now())
  if (now - beat < 5000) {
    const call = `${app}/.da-call-${now}-${Math.random().toString(36).slice(2, 8)}`
    if (await $.fs.write(call, pid.join('\n') + '\n').then(() => true, () => false)) return undefined
  }
  if (o !== 'windows') {
    const r = await $.process.run(['/bin/sh', '-c', 'nohup "$0" "$@" >/dev/null 2>&1 &', electronPath(app, o), app, ...pid], { cwd: app, timeoutMs: 15000 })
    return r.exitCode === 0 ? undefined : `DA 没能启动（退出码 ${r.exitCode}）：${(r.stderr || '').slice(0, 300)}`
  }
  // Windows: launch.vbs starts it with no console window; if Windows Script
  // Host is switched off on this PC, launch.ps1 does the same with PowerShell.
  const vbs = await $.process.run(['wscript.exe', '//nologo', `${app}/launch.vbs`, ...pid], { cwd: app, timeoutMs: 15000 }).catch(() => null)
  if (vbs && vbs.exitCode === 0) return undefined
  const ps = await $.process.run(
    ['powershell.exe', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', `${app}/launch.ps1`, ...pid],
    { cwd: app, timeoutMs: 15000 },
  )
  return ps.exitCode === 0 ? undefined : `DA 没能启动：${(ps.stderr || ps.stdout || '').slice(0, 300)}`
}

// ---- "it needs your click" -------------------------------------------------------
// When Claude Code stops to ask the person whether a tool may run, DA waits and
// knocks on the screen. This session marks each such call with a small file,
// app/.da-ask-<id> in the plugin's own folder (where the buddy runs from, and
// watches), and removes it as the call goes ahead or the turn moves on.
const asking = new Map<string, number>() // tool_use_id -> when it was asked
const HERE = 'DA 来了：左键拖动，滚轮缩放，右键或齿轮打开设置。'
async function claudeDir($: EngineInterface): Promise<string | undefined> {
  return `${$.plugin.root}/app`
}
const flagName = (id: string) => `.da-ask-${id.replace(/[^A-Za-z0-9_-]/g, '')}`
async function unflag($: EngineInterface, id?: string) {
  const dir = await claudeDir($).catch(() => undefined)
  for (const k of id ? [id] : [...asking.keys()]) {
    if (!asking.delete(k) || !dir) continue
    await $.fs.remove(`${dir}/${flagName(k)}`).catch(() => {})
  }
}
// An ask older than this, when a later call goes ahead, was settled.
const SETTLED_MS = 1500
// Questions to the person (pick an option, approve a plan) have their own look.
const QUESTION = /^(AskUserQuestion|ExitPlanMode)$/
// The key of this process's "the session waits on the person" file, once made.
let stateKey = ''

export const register: Register = on => {
  on('tool.check', async ($, e, next) => {
    const r = await next(e)
    const id = e.tool_use_id
    if (!id) return r
    if (r && r.decision === 'ask' && e.approver && !QUESTION.test(e.tool)) {
      const dir = await claudeDir($).catch(() => undefined)
      if (dir) {
        asking.set(id, Date.now())
        // with this Claude Code's pid: a session closed mid-ask leaves no knock behind
        const pid = (await $.process.hookEnv().catch(() => ({}) as Record<string, string | undefined>)).CLAUDE_PID || ''
        await $.fs.write(`${dir}/${flagName(id)}`, `${Date.now()} ${pid}`).catch(() => asking.delete(id))
      }
    } else if (asking.size) {
      // a later call went ahead, so the ask before it was settled. Not one
      // checked alongside it, though (calls made together are checked within
      // moments of each other, while the question is still on screen).
      const now = Date.now()
      for (const [k, at] of [...asking]) if (k !== stateKey && now - at > SETTLED_MS) await unflag($, k)
    }
    return r
  }).catch(($, e, next) => next(e)) // never in the way of the verdict
  // Anything else that waits on the person: a settings hook's "confirm this
  // command", a sandbox request, a dialog, a question. The session says it
  // waits; one file stands for it until the session moves on. Its name holds
  // this Claude Code's pid: several Claude Codes share the plugin's folder, and
  // one moving on must not take away another's knock.
  on('session.state', async ($, e, next) => {
    if (e.status === 'waiting') {
      if (!stateKey || !asking.has(stateKey)) {
        const dir = await claudeDir($).catch(() => undefined)
        if (dir) {
          const pid = (await $.process.hookEnv().catch(() => ({}) as Record<string, string | undefined>)).CLAUDE_PID || ''
          stateKey ||= `state-${pid || Math.random().toString(36).slice(2, 10)}`
          const key = stateKey
          asking.set(key, Date.now())
          await $.fs.write(`${dir}/${flagName(key)}`, `${Date.now()} ${pid}`).catch(() => asking.delete(key))
        }
      }
    } else if (stateKey && asking.has(stateKey)) await unflag($, stateKey)
    return next(e)
  }).catch(($, e, next) => next(e))
  // Allowed: the call starts to run.
  on('tool.run', async ($, e, next) => {
    if (asking.has(e.tool_use_id)) await unflag($, e.tool_use_id)
    return next(e)
  }).catch(($, e, next) => next(e))
  // Refused, or the person typed instead: the turn moves on or ends.
  on('prompt.submit', async ($, e, next) => {
    if (asking.size) await unflag($)
    // /da, /Da, /dA: a command's name has one spelling (another differing only
    // by case is refused), so the other spellings are caught here and answered
    // like /DA, without reaching the model.
    // Only the person's own message (terminal, desktop app, phone), not one
    // a plugin, a schedule or another session sent.
    const own = !e.origin || ['composer', 'bridge', 'sdk', 'unclassified'].includes(e.origin.kind)
    if (own && !e.command && /^\s*\/da\s*$/i.test(e.text)) {
      const err = await launch($, true)
      return { drop: err ?? HERE }
    }
    return next(e)
  }).catch(($, e, next) => next(e))
  on('turn.complete', async ($, e, next) => {
    if (asking.size) await unflag($)
    return next(e)
  })
  on('session.end', async ($, e, next) => {
    if (asking.size) await unflag($)
    return next(e)
  })

  on('session.start', async ($, e, next) => {
    // /DA; other spellings (/da, /Da) are caught at prompt.submit
    await $.command.register({ name: 'DA', description: '把 DA 叫出来' }).catch(() => {})
    // not a call: only tells a DA that is already out about this session
    void launch($)
      .then(err => {
        if (err) $.ui.log(err)
      })
      .catch(err => $.ui.log(`DA 启动出错：${err}`))
    return next(e)
  })
  on('command.run', { command: 'DA' }, async $ => {
    const err = await launch($, true)
    return { text: err ?? HERE }
  })
}

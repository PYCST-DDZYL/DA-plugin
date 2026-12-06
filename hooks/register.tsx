// DA plugin (晃晃): opens the Live2D desktop buddy (../app) with every Claude
// Code session. The first time, it installs what the buddy needs (Electron and
// Live2D Cubism Core) with the system's own tools: PowerShell on Windows
// (app/scripts/setup.ps1), sh + curl on macOS and Linux (app/scripts/setup.sh).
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

async function launch($: EngineInterface): Promise<string | undefined> {
  const app = `${$.plugin.root}/app`
  const o = await os($)
  if (!(await ready($, app, o))) {
    const err = await setup($, app, o)
    if (err) return err
  }
  const env = await $.process.hookEnv()
  const pid = env.CLAUDE_PID ? [`--claude-pid=${env.CLAUDE_PID}`] : []
  // A session with its own config folder writes its transcripts there.
  if (env.CLAUDE_CONFIG_DIR) pid.push(`--claude-dir=${env.CLAUDE_CONFIG_DIR}`)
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

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    // /DA, and /da too. Should the alias ever be refused, keep /DA alone.
    const description = '把 DA 叫出来（没出现或关掉了时用）'
    await $.command
      .register({ name: 'DA', description, aliases: ['da'] })
      .catch(() => $.command.register({ name: 'DA', description }))
      .catch(() => {})
    void launch($)
      .then(err => {
        if (err) $.ui.log(err)
      })
      .catch(err => $.ui.log(`DA 启动出错：${err}`))
    return next(e)
  })
  on('command.run', { command: 'DA' }, async $ => {
    const err = await launch($)
    return { text: err ?? 'DA 来了：左键拖动，滚轮缩放，右键或齿轮打开设置。' }
  })
}

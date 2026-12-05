// DA plugin (晃晃): opens the Live2D desktop buddy (../app) with every Claude
// Code session. The first time, it installs what the buddy needs (Electron and
// Live2D Cubism Core) by running app/scripts/setup.js with Node.js.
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
async function setup($: EngineInterface, app: string): Promise<string | undefined> {
  const lock = `${app}/.setup-lock`
  if (await $.fs.exists(lock)) {
    const since = Number(await $.fs.read(lock)) || 0
    if (Date.now() - since < 10 * 60 * 1000) return '晃晃正在另一个对话里安装，装好后输入 /DA 叫它出来。'
  }
  await $.fs.write(lock, String(Date.now()))
  $.ui.toast('晃晃第一次启动：正在下载需要的组件（约 100MB），1～3 分钟，装好会自己出来。')
  try {
    const r = await $.process.run(['node', 'scripts/setup.js'], { cwd: app, timeoutMs: 10 * 60 * 1000 })
    if (r.exitCode !== 0) {
      const why = (r.stderr || r.stdout || '').trim().split('\n').slice(-3).join(' ')
      return `晃晃安装失败：${why.slice(0, 400)}\n修好后输入 /DA 重试。`
    }
    return undefined
  } catch (e) {
    return `晃晃安装失败（${String(e).slice(0, 200)}）。最常见的原因是没装 Node.js：去 https://nodejs.org 装 LTS 版，再输入 /DA。`
  } finally {
    await $.fs.write(lock, '0').catch(() => {})
  }
}

async function launch($: EngineInterface): Promise<string | undefined> {
  const app = `${$.plugin.root}/app`
  const o = await os($)
  if (!(await ready($, app, o))) {
    const err = await setup($, app)
    if (err) return err
  }
  const env = await $.process.hookEnv()
  const pid = env.CLAUDE_PID ? [`--claude-pid=${env.CLAUDE_PID}`] : []
  const argv =
    o === 'windows'
      ? ['wscript.exe', '//nologo', `${app}/launch.vbs`, ...pid]
      : ['/bin/sh', '-c', 'nohup "$0" "$@" >/dev/null 2>&1 &', electronPath(app, o), app, ...pid]
  const r = await $.process.run(argv, { cwd: app, timeoutMs: 15000 })
  if (r.exitCode !== 0) return `晃晃没能启动（退出码 ${r.exitCode}）：${(r.stderr || '').slice(0, 300)}`
  return undefined
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'DA', description: '把晃晃小人叫出来（没出现或关掉了时用）' })
    void launch($)
      .then(err => {
        if (err) $.ui.log(err)
      })
      .catch(err => $.ui.log(`晃晃启动出错：${err}`))
    return next(e)
  })
  on('command.run', { command: 'DA' }, async $ => {
    const err = await launch($)
    return { text: err ?? '晃晃来了：左键拖动，滚轮缩放，右键或齿轮打开设置。' }
  })
}

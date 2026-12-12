// claude plugin test .  — the /DA flow, with the machine mocked: what the plugin
// asks to run on a fresh install, on a ready install, and when things fail.
import { expect, test } from 'claude-code/testing'

type Run = { argv: readonly string[]; cwd?: string }

function machine(on: any, opts: { platform: string; installed: boolean; failSetup?: boolean; failWscript?: boolean; configDir?: string }) {
  const runs: Run[] = []
  const toasts: string[] = []
  const files = new Map<string, string>()
  let installed = opts.installed
  on('session.info', () => ({ value: { platform: opts.platform } as any }))
  on('process.hookEnv', () => ({ value: { CLAUDE_PID: '4242', ...(opts.configDir ? { CLAUDE_CONFIG_DIR: opts.configDir } : {}) } }))
  const specs: any[] = []
  on('command.register', (_: any, e: any) => {
    specs.push(e)
    return { value: { command: 'DA' } }
  })
  on('ui.toast', (_: any, e: any) => {
    toasts.push(String(e.text ?? e))
    return { value: undefined }
  })
  on('fs.exists', (_: any, e: { path: string }) => {
    if (/electron(\.exe)?$|Electron$|live2dcubismcore\.min\.js$/.test(e.path)) return { value: installed }
    return { value: files.has(e.path) }
  })
  on('fs.read', (_: any, e: { path: string }) => ({ value: files.get(e.path) ?? '' }))
  on('fs.write', (_: any, e: { path: string; text: string }) => {
    files.set(e.path, e.text)
    return { value: undefined }
  })
  on('fs.remove', (_: any, e: { path: string }) => {
    files.delete(e.path)
    return { value: undefined }
  })
  on('process.run', (_: any, e: { argv: readonly string[]; init?: { cwd?: string } }) => {
    runs.push({ argv: e.argv, cwd: e.init?.cwd })
    const cmd = e.argv.join(' ')
    if (/setup\.(ps1|sh)/.test(cmd)) {
      if (opts.failSetup) return { value: { exitCode: 1, stdout: '[DA setup] Downloading x\n[DA setup] ERROR: Electron could not be downloaded.', stderr: '' } }
      installed = true
      return { value: { exitCode: 0, stdout: '[DA setup] Done.', stderr: '' } }
    }
    if (e.argv[0] === 'wscript.exe' && opts.failWscript) return { value: { exitCode: 1, stdout: '', stderr: 'Windows Script Host is disabled' } }
    return { value: { exitCode: 0, stdout: '', stderr: '' } }
  })
  return { runs, toasts, specs, files }
}

test('Windows, first run: installs with PowerShell, then launches with the session pid', async ($, on) => {
  const m = machine(on, { platform: 'windows', installed: false })
  const { text } = await $.command.run({ command: 'DA' })
  expect(text).toContain('DA 来了')
  expect(m.runs.length).toBe(2)
  expect(m.runs[0].argv[0]).toBe('powershell.exe')
  expect(m.runs[0].argv.join(' ')).toContain('scripts/setup.ps1')
  expect(m.runs[1].argv[0]).toBe('wscript.exe')
  expect(m.runs[1].argv.join(' ')).toContain('launch.vbs')
  expect(m.runs[1].argv).toContain('--claude-pid=4242')
  expect(m.toasts.length).toBe(1)
})

test('Windows, already installed: launches straight away, no setup', async ($, on) => {
  const m = machine(on, { platform: 'windows', installed: true })
  await $.command.run({ command: 'DA' })
  expect(m.runs.length).toBe(1)
  expect(m.runs[0].argv[0]).toBe('wscript.exe')
  expect(m.toasts.length).toBe(0)
})

test('a session with its own CLAUDE_CONFIG_DIR tells the buddy where its transcripts are', async ($, on) => {
  const m = machine(on, { platform: 'windows', installed: true, configDir: 'D:/cc-work' })
  await $.command.run({ command: 'DA' })
  expect(m.runs[0].argv).toContain('--claude-pid=4242')
  expect(m.runs[0].argv).toContain('--claude-dir=D:/cc-work')
})

test('without CLAUDE_CONFIG_DIR no folder is passed', async ($, on) => {
  const m = machine(on, { platform: 'windows', installed: true })
  await $.command.run({ command: 'DA' })
  expect(m.runs[0].argv.some(a => a.startsWith('--claude-dir='))).toBe(false)
})

test('Windows Script Host switched off: falls back to launch.ps1', async ($, on) => {
  const m = machine(on, { platform: 'windows', installed: true, failWscript: true })
  const { text } = await $.command.run({ command: 'DA' })
  expect(text).toContain('DA 来了')
  expect(m.runs[1].argv.join(' ')).toContain('launch.ps1')
  expect(m.runs[1].argv).toContain('--claude-pid=4242')
})

test('a failed download says why, and does not launch', async ($, on) => {
  const m = machine(on, { platform: 'windows', installed: false, failSetup: true })
  const { text } = await $.command.run({ command: 'DA' })
  expect(text).toContain('安装失败')
  expect(text).toContain('ERROR: Electron could not be downloaded')
  expect(m.runs.length).toBe(1)
})

test('macOS: installs with setup.sh and launches the app bundle', async ($, on) => {
  const m = machine(on, { platform: 'macos', installed: false })
  await $.command.run({ command: 'DA' })
  expect(m.runs[0].argv.join(' ')).toContain('scripts/setup.sh')
  expect(m.runs[1].argv[0]).toBe('/bin/sh')
  expect(m.runs[1].argv.join(' ')).toContain('Electron.app/Contents/MacOS/Electron')
})

test('a new session registers /DA and only checks in with a DA already out', async ($, on) => {
  const m = machine(on, { platform: 'windows', installed: true })
  const specs = m.specs
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true } as any)
  // the launch runs unawaited after session.start; let it settle
  for (let i = 0; i < 20 && m.runs.length === 0; i++) await new Promise(r => setTimeout(r, 10))
  const run = m.runs.find(r => r.argv[0] === 'wscript.exe')
  expect(run).toBeTruthy()
  // the buddy exits at once when none is out: nothing comes up uncalled
  expect(run!.argv).toContain('--if-running')
  expect(run!.argv).not.toContain('--summon')
  expect(specs[0].name).toBe('DA')
})

test('a new session on a fresh install downloads nothing and opens nothing', async ($, on) => {
  const m = machine(on, { platform: 'windows', installed: false })
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true } as any)
  for (let i = 0; i < 20; i++) await new Promise(r => setTimeout(r, 10))
  expect(m.runs.length).toBe(0)
  expect(m.toasts.length).toBe(0)
})

test('a new session with DA out from this copy: a call file without --summon', async ($, on) => {
  const m = machine(on, { platform: 'windows', installed: true })
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  // learn this copy's app folder from a /DA launch, then mark DA alive there
  await $.command.run({ command: 'DA' })
  const app = String(m.runs[0].argv[2]).replace(/[\\/]launch\.vbs$/, '').replace(/\//g, '\\')
  m.files.set(`${app}\\.da-alive`, `${8e15} 999\n`)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true } as any)
  for (let i = 0; i < 20; i++) await new Promise(r => setTimeout(r, 10))
  expect(m.runs.length).toBe(1)
  const calls = [...m.files.keys()].filter(k => /[\\/]app[\\/]\.da-call-/.test(k))
  expect(calls.length).toBe(1)
  expect(m.files.get(calls[0])).toContain('--if-running')
  expect(m.files.get(calls[0])).not.toContain('--summon')
})


test('/da, /Da and /dA call DA up like /DA, without reaching the model', async ($, on) => {
  const m = machine(on, { platform: 'windows', installed: true })
  let reached = 0
  on('prompt.submit', (_: any, e: any) => {
    reached += 1
    return { text: e.text }
  })
  for (const text of ['/da', '/Da', ' /dA ']) {
    const r: any = await $.prompt.submit({ text, origin: { kind: 'composer' } } as any)
    expect(r.drop).toContain('DA 来了')
  }
  expect(reached).toBe(0)
  expect(m.runs.filter(r => r.argv[0] === 'wscript.exe' && r.argv.includes('--summon')).length).toBe(3)
  // anything else goes on to the model
  await $.prompt.submit({ text: '/data please' } as any)
  await $.prompt.submit({ text: 'fix the /da route' } as any)
  await $.prompt.submit({ text: '/da', origin: { kind: 'plugin', plugin: 'x' } } as any)
  expect(reached).toBe(3)
})

test('DA already running from this copy: /DA hands it a call file, no second process', async ($, on) => {
  const m = machine(on, { platform: 'windows', installed: true })
  const alive = () => [...m.files.keys()].find(k => /[\\/]app[\\/]\.da-alive$/.test(k))
  // not running yet: start it the usual way
  await $.command.run({ command: 'DA' })
  expect(m.runs.filter(r => r.argv[0] === 'wscript.exe').length).toBe(1)
  // running (a fresh beat beside the app): a call file, nothing started
  // (paths reach the fs as Windows writes them)
  const app = String(m.runs[0].argv[2]).replace(/[\\/]launch\.vbs$/, '').replace(/\//g, '\\')
  m.files.set(`${app}\\.da-alive`, `${8e15} 999\n`) // (a beat newer than any clock)
  expect(alive()).toBeTruthy()
  await $.command.run({ command: 'DA' })
  expect(m.runs.filter(r => r.argv[0] === 'wscript.exe').length).toBe(1)
  const calls = [...m.files.keys()].filter(k => /[\\/]app[\\/]\.da-call-/.test(k))
  expect(calls.length).toBe(1)
  expect(m.files.get(calls[0])).toContain('--claude-pid=4242')
  expect(m.files.get(calls[0])).toContain('--summon')
  // a stale beat (DA gone without cleaning up): start it again
  m.files.set(`${app}\\.da-alive`, `1000 999\n`)
  await $.command.run({ command: 'DA' })
  expect(m.runs.filter(r => r.argv[0] === 'wscript.exe').length).toBe(2)
})

test('waiting on the person knocks: one file per Claude Code, gone once the session moves on', async ($, on) => {
  const m = machine(on, { platform: 'windows', installed: true })
  on('session.state', (_: any, e: any) => ({ status: e.status }))
  const flags = () => [...m.files.keys()].filter(k => /[\\/]app[\\/]\.da-ask-/.test(k))
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  expect(flags().length).toBe(1)
  expect(flags()[0]).toContain('.da-ask-state-4242')
  expect(m.files.get(flags()[0])).toContain(' 4242')
  // still waiting (a burst folding to the same state): no second file, same start
  const first = m.files.get(flags()[0])
  await $.session.state({ status: 'waiting', waitingFor: 'dialog open' })
  expect(flags().length).toBe(1)
  expect(m.files.get(flags()[0])).toBe(first)
  await $.session.state({ status: 'busy' })
  expect(flags().length).toBe(0)
  await $.session.state({ status: 'waiting', waitingFor: 'input needed' })
  expect(flags().length).toBe(1)
  await $.session.state({ status: 'idle' })
  expect(flags().length).toBe(0)
})

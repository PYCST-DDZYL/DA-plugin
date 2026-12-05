// One-time setup, run by the plugin the first time (or by hand: `node scripts/setup.js`).
// 1. installs Electron (the window the buddy lives in)
// 2. downloads Live2D Cubism Core (Live2D's own runtime, not kept in this repo)
// Safe to run again: it skips what is already there. Exit code 0 = ready.
const { spawnSync } = require('child_process')
const fs = require('fs')
const path = require('path')
const https = require('https')

const APP = path.join(__dirname, '..')
const ELECTRON = '33.4.11'
const CORE_URL = 'https://cubism.live2d.com/sdk-web/cubismcore/live2dcubismcore.min.js'
const CORE = path.join(APP, 'vendor', 'live2dcubismcore.min.js')
// Used when the default download (GitHub) fails, e.g. on networks in China.
const MIRROR = 'https://npmmirror.com/mirrors/electron/'

const log = m => console.log(`[DA setup] ${m}`)

function electronBinary() {
  const dist = path.join(APP, 'node_modules', 'electron', 'dist')
  const exe =
    process.platform === 'win32'
      ? path.join(dist, 'electron.exe')
      : process.platform === 'darwin'
        ? path.join(dist, 'Electron.app', 'Contents', 'MacOS', 'Electron')
        : path.join(dist, 'electron')
  return fs.existsSync(exe) ? exe : null
}

function run(cmd, args, env) {
  // npm is npm.cmd on Windows and needs a shell; give it one command line
  // (all our arguments are plain words, nothing to quote).
  const viaShell = process.platform === 'win32' && cmd === 'npm'
  const r = spawnSync(viaShell ? [cmd, ...args].join(' ') : cmd, viaShell ? [] : args, {
    cwd: APP,
    stdio: 'inherit',
    shell: viaShell,
    env: { ...process.env, ...env },
  })
  return r.status === 0
}

async function installElectron() {
  if (electronBinary()) return log('Electron already installed.')
  log(`Installing Electron ${ELECTRON} (about 100 MB, once)...`)
  // --ignore-scripts, then its installer by hand: some npm setups skip
  // dependency install scripts silently, which leaves Electron without a binary.
  if (!run('npm', ['install', '--no-audit', '--no-fund', '--ignore-scripts', '--no-save', `electron@${ELECTRON}`])) {
    throw new Error('npm install failed. Is Node.js (with npm) installed? https://nodejs.org')
  }
  // Electron's own installer unzips with extract-zip, which on recent Node
  // versions can quietly extract nothing but a licence file. So: download the
  // zip with Electron's own downloader, and unzip it with the system's tool.
  const zip = await fetchElectronZip()
  const dist = path.join(APP, 'node_modules', 'electron', 'dist')
  fs.rmSync(dist, { recursive: true, force: true })
  fs.mkdirSync(dist, { recursive: true })
  unzip(zip, dist)
  const rel = { win32: 'electron.exe', darwin: 'Electron.app/Contents/MacOS/Electron' }[process.platform] || 'electron'
  fs.writeFileSync(path.join(APP, 'node_modules', 'electron', 'path.txt'), rel)
  if (!electronBinary()) throw new Error(`Electron could not be unpacked from ${zip}.`)
  if (process.platform !== 'win32') fs.chmodSync(electronBinary(), 0o755)
  log('Electron ready.')
}

async function fetchElectronZip() {
  const { downloadArtifact } = require(path.join(APP, 'node_modules', '@electron', 'get'))
  const get = mirror =>
    downloadArtifact({
      version: ELECTRON,
      artifactName: 'electron',
      platform: process.platform,
      arch: process.env.npm_config_arch || process.arch,
      ...(mirror ? { mirrorOptions: { mirror } } : {}),
    })
  const own = process.env.ELECTRON_MIRROR
  try {
    return await get(own)
  } catch (e) {
    if (own) throw new Error(`Electron download failed from ${own}: ${e.message}`)
    log(`Download from GitHub failed (${e.message}); trying the npmmirror.com mirror...`)
    try {
      return await get(MIRROR)
    } catch (e2) {
      throw new Error(`Electron could not be downloaded (${e2.message}). Check the network/proxy and run setup again.`)
    }
  }
}

function unzip(zip, dir) {
  const tries =
    process.platform === 'win32'
      ? [
          // bsdtar built into Windows 10+ (by full path: Git's GNU tar can't unzip)
          [path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', zip, '-C', dir]],
          ['powershell.exe', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${zip}' -DestinationPath '${dir}' -Force`]],
        ]
      : process.platform === 'darwin'
        ? [['ditto', ['-x', '-k', zip, dir]]] // keeps the app bundle's links
        : [['unzip', ['-q', '-o', zip, '-d', dir]], ['bsdtar', ['-xf', zip, '-C', dir]], ['python3', ['-m', 'zipfile', '-e', zip, dir]]]
  for (const [cmd, args] of tries) {
    const r = spawnSync(cmd, args, { stdio: 'inherit' })
    if (r.status === 0) return
  }
  throw new Error('No tool to unzip Electron was found (on Linux, install "unzip").')
}

function download(url, out, redirects = 5) {
  return new Promise((resolve, reject) => {
    https
      .get(url, res => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
          res.resume()
          return resolve(download(new URL(res.headers.location, url).toString(), out, redirects - 1))
        }
        if (res.statusCode !== 200) {
          res.resume()
          return reject(new Error(`HTTP ${res.statusCode}`))
        }
        const tmp = out + '.part'
        const file = fs.createWriteStream(tmp)
        res.pipe(file)
        file.on('finish', () => file.close(() => (fs.renameSync(tmp, out), resolve())))
        file.on('error', reject)
      })
      .on('error', reject)
  })
}

async function installCore() {
  if (fs.existsSync(CORE) && fs.statSync(CORE).size > 100000) return log('Cubism Core already present.')
  log('Downloading Live2D Cubism Core from live2d.com...')
  fs.mkdirSync(path.dirname(CORE), { recursive: true })
  try {
    await download(CORE_URL, CORE)
  } catch (e) {
    throw new Error(`Cubism Core download failed (${e.message}). Download ${CORE_URL} into ${path.dirname(CORE)} by hand.`)
  }
  if (fs.statSync(CORE).size < 100000) throw new Error('Cubism Core download looks incomplete; run setup again.')
  log('Cubism Core ready.')
}

;(async () => {
  try {
    await installElectron()
    await installCore()
    log('Done.')
  } catch (e) {
    console.error(`[DA setup] ${e.message}`)
    process.exit(1)
  }
})()

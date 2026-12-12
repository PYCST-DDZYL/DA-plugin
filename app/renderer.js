/* global PIXI, buddy */
// Draws the Live2D model and swings it. Only the head angles are driven by
// hand; the model's own physics (made by its author) turns those into the body
// lean, the whole-figure sway and the sweat drop's swing.

// Per mode (see activity.js): sway size (0..1 of each parameter's range),
// speed (Hz), mouth opening (0..1), a held head tilt / nod, sweat, tongue.
// smile: 0..1, only for 等你回复: the model author's own smile (eye smile + mouth
// form together, as their VTube Studio setup drives it from one input). 闲着 and
// 做完了 keep their original mouth-only smile.
const LEVELS = [
  { amp: 0.2, hz: 0.33, mouth: 0.08, smile: 0, tilt: 0, nod: 0, sweat: false, tongue: false }, // 0 闲着 · 轻轻摇
  { amp: 0.33, hz: 0.52, mouth: 0.15, smile: 0, tilt: 0, nod: 0, sweat: false, tongue: false }, // 1 慢晃 · 思考
  { amp: 0.45, hz: 0.75, mouth: 0.35, smile: 0, tilt: 0, nod: 0, sweat: false, tongue: false }, // 2 中晃
  { amp: 0.68, hz: 1.2, mouth: 0.6, smile: 0, tilt: 0, nod: 0, sweat: true, tongue: false }, // 3 快晃
  { amp: 0.95, hz: 1.9, mouth: 0.9, smile: 0, tilt: 0, nod: 0, sweat: true, tongue: true }, // 4 狂晃
  { amp: 0.1, hz: 0.4, mouth: 0.45, smile: 1, tilt: 0.42, nod: 0.1, sweat: false, tongue: false, wait: true }, // 5 等你回复：歪头笑着看你
  { amp: 0.55, hz: 2.6, mouth: 1.0, smile: 0, tilt: 0, nod: 0, sweat: false, tongue: false, party: true }, // 6 做完庆祝：蹦跳
  { amp: 0.04, hz: 0.3, mouth: 0.3, smile: 0, tilt: 0, nod: 0.05, sweat: false, tongue: false, wait: true, knock: true }, // 7 等你点允许：盯着你，一轮轮敲屏幕
  { amp: 0.12, hz: 0.9, mouth: 0.85, smile: 0, tilt: 0, nod: 0, sweat: false, tongue: false, wait: true, bounce: true }, // 8 半分钟还不点：急得原地直跳
  { amp: 0, hz: 0.2, mouth: 0.18, smile: 0, tilt: 0.38, nod: -0.25, sweat: false, tongue: false, wait: true, sleep: true }, // 9 等了 100 秒：呼呼大睡
]
// The knock: lean in towards the screen, tap three times, lean back; again
// and again. Each tap flashes short strokes either side of the head.
const KNOCK = { first: 0.4, period: 1.8, len: 1.05, taps: [0.28, 0.5, 0.72], tapW: 0.08, lean: 0.06, tapLean: 0.022 }
// The bounce: up and down like a rubber ball. Each hop is pressed into the
// ground (squashed flat, then let go), then a flight on a parabola: slow at
// the top, fast near the ground and drawn out a little tall by the speed,
// with a small wobble on leaving the ground. Hops differ a little in height
// (a higher one takes longer, as falling does) and lean to alternate sides.
// When it is time to stop, the hop under way is finished and lands squashed
// once more: it never stops in mid-air. A shadow grows and shrinks under it.
const BOUNCE = { ground: 0.23, air: 0.62, height: 0.14, squash: 0.2, stretch: 0.06, rock: 0.95, vary: 0.14 }

const canvas = document.getElementById('stage')
// Sharpness: draw at least at 2x and give the 2048-px texture mipmaps, so it
// is scaled down cleanly instead of turning soft or grainy.
const app = new PIXI.Application({
  view: canvas, // sized by fit() below, not by Pixi's own (deferred) resizeTo
  width: window.innerWidth,
  height: window.innerHeight,
  backgroundAlpha: 0,
  antialias: true,
  autoDensity: true,
  resolution: Math.max(2, window.devicePixelRatio || 1),
  preserveDrawingBuffer: true, // lets the mouse test read what is drawn (see onModel)
})

let level = 0
let amp = 0
let hz = LEVELS[0].hz
let phase = 0
let tilt = 0
let nod = 0
let mouthK = 0
let smileK = 0
let knockT = 0 // seconds spent waiting for a click (level 7)
let knockK = 0 // how much of the waiting look is on, eased
let bounceK = 0 // how much of the bouncing look (brows) is on, eased
// the hop under way: 'hop' (ground then flight), 'land' (the last landing),
// or null; its time, its length in the air, its height (0..1) and its side
const hop8 = { phase: null, t: 0, air: 0, h: 1, side: 1 }
// Asleep: eyes shut, head drooped to one side, slow breaths; Zs float up from
// beside the head, growing and fading, and a bubble from the nose swells and
// shrinks with each breath, grows breath by breath, and pops now and then.
const SLEEP = { breath: 3.2, zEvery: 1.3, zLife: 4.2, popEvery: 4 }
let sleepK = 0 // how far asleep, eased (eyes droop shut, open fast on waking)
let sleepT = 0
const zs = [] // the Zs in the air: { t, side }
let zNext = 0
// A poke (a click): where, on the face or the belly, and what DA was
// doing then: idle (a happy smile), working (an annoyed glance), asleep
// (startled awake, looks around, blinks, dozes off again). Not while it
// knocks or bounces: it is waiting for a click elsewhere then.
const POKE = { idle: 2.2, work: 1.9, sleep: 5.2 }
let poke = null // { t, x, y, face, side, mood, len }
// The logo on the belly, while it works: a small squeeze now and then, in
// time with the sway, and a slight turn with it. Busier, a little more.
// (Drawn on the belly itself: its part of the mesh is moved, the fabric
// around it eased along.) LOGO_UV is where it sits on the texture.
const LOGO = { squeeze: 0.08, turn: 0.08 }
const LOGO_UV = { u: 0.2563, v: 0.6167, ru: 0.0635, rv: 0.1187 }
const logoFx = { s: 1, rot: 0 }
let logoK = 0
// Idle (level 0): now and then, every 15 to 30 seconds, one small act, never
// the same twice running; the plain idle sway in between. A look around, a
// wink at you, a hummed tune (notes float up), a bubble-gum bubble that
// grows and pops on its face, a snooze (dozes off: Zs and a nose bubble, as
// when asleep; the bubble pops and wakes it with a start).
const IDLE = { gapMin: 15, gapMax: 30, first: 10, len: { look: 3.4, wink: 1.5, hum: 5.5, gum: 5, snore: 8.5 } }
const SNORE_WAKE = 6.6 // when, in the snooze, the bubble pops
let napping = false
let idleAct = null // { kind, t, len, notes: [], noteNext }
let idleWait = IDLE.first
let idleLast = null
let idleK = 0 // eased: an act fades out if DA gets busy mid-way
function startIdle(kind) {
  idleAct = { kind, t: 0, len: IDLE.len[kind], notes: [], noteNext: 0.3 }
  idleLast = kind
}
const smooth = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))
const env = (t, a, hold, b) => (t < a ? t / a : t < hold ? 1 : Math.max(0, 1 - (t - hold) / b))
let blinkAt = performance.now() + 2500
let blinkT = -1

buddy.onLevel(lv => {
  level = Math.max(0, Math.min(LEVELS.length - 1, lv | 0))
})
const caption = document.getElementById('caption')
buddy.onDemo(text => {
  caption.textContent = text
})
// 试晃 asks for one idle act now (it sets level 0 first).
buddy.onAct(kind => {
  if (IDLE.len[kind]) startIdle(kind)
})

// Effects (switched in the settings panel; main.js keeps and saves them).
let fx = {
  head: true, // 转头
  body: true, // 扭身 (the model's physics: body lean and whole-figure sway)
  sweat: true, // 甩汗
  tongue: true, // 吐舌
  mouth: true, // 张嘴
  blink: true, // 眨眼
  eyes: true, // 眼珠乱转
  smile: true, // 笑脸（闲着、庆祝时）
  tilt: true, // 歪头（等你回复时）
  hop: true, // 蹦跳（庆祝时）
  strength: 1, // 幅度
  speed: 1, // 速度
}
// Hidden (只在 Claude Code 里 mode, another app in front): stop drawing, so a
// hidden buddy costs no CPU or GPU. The model's own update runs on the shared ticker.
buddy.onPause(on => {
  for (const t of [app.ticker, PIXI.Ticker.shared]) on ? t.stop() : t.start()
})
buddy.onFx(next => {
  fx = { ...fx, ...next }
})

// Linear up to 0.8, then eases towards 1 without ever reaching a flat top.
function soft(x) {
  const m = Math.abs(x)
  return m <= 0.8 ? x : Math.sign(x) * (0.8 + 0.2 * Math.tanh((m - 0.8) / 0.2))
}
function lerp(a, b, k) {
  return a + (b - a) * k
}

;(async () => {
  const model = await PIXI.live2d.Live2DModel.from('model/buddy.model3.json', {
    autoInteract: false,
    autoUpdate: true,
  })
  // The bounce's shadow, under the figure.
  const shadow = new PIXI.Graphics()
  app.stage.addChild(shadow)
  app.stage.addChild(model)
  // Marks drawn over the figure (the knock's strokes, the Zs, the bubble).
  const marks = new PIXI.Graphics()
  app.stage.addChild(marks)
  const dream = new PIXI.Graphics()
  app.stage.addChild(dream)
  const idleFx = new PIXI.Graphics() // the notes, the gum
  app.stage.addChild(idleFx)
  const ripple = new PIXI.Graphics()
  app.stage.addChild(ripple)
  // The mouse test: is the figure itself drawn here? Not the Zs, notes,
  // bubbles, ripples or shadow drawn round it: the figure alone is drawn into
  // a texture of its own (again at most every 40ms) and read there.
  let hitRT = null
  let hitAt = -1
  modelAt = (x, y) => {
    const r = app.renderer.resolution
    const W = app.screen.width, H = app.screen.height
    if (!hitRT || hitRT.width !== W || hitRT.height !== H || hitRT.resolution !== r) {
      if (hitRT) hitRT.destroy(true)
      hitRT = PIXI.RenderTexture.create({ width: W, height: H, resolution: r })
      hitAt = -1
    }
    const now = performance.now()
    if (now - hitAt > 40) {
      app.renderer.render(model, { renderTexture: hitRT, clear: true, skipUpdateTransform: true })
      hitAt = now
    }
    app.renderer.renderTexture.bind(hitRT)
    const gl = app.renderer.gl
    gl.readPixels(Math.round(x * r), Math.round(y * r), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
    app.renderer.renderTexture.bind(null)
    return px[3] > 40
  }
  // A click pokes DA where it lands.
  window.pokeAt = (x, y) => {
    const t = LEVELS[level]
    if (t.knock || t.bounce) return
    const h = headOnScreen()
    if (!h) return
    if (x === 'face') { x = h.x + h.w * 0.2; y = h.y + h.w * 0.15 }
    else if (x == null) { x = h.x - h.w * 0.15; y = h.y + h.w * 2.1 } // the belly, a little left
    const face = Math.hypot(x - h.x, (y - h.y) * 1.2) < h.w * 1.1
    const mood = t.sleep ? 'sleep' : level >= 1 && level <= 4 ? 'work' : 'idle'
    poke = { t: 0, x, y, face, side: x < h.x ? -1 : 1, mood, len: POKE[mood], w: h.w }
  }

  const core = model.internalModel.coreModel
  const ids = core._model ? null : null // (kept for clarity: we look ids up by name below)
  const range = id => {
    const i = core.getParameterIndex(id)
    if (i < 0) return null
    const min = core.getParameterMinimumValue(i)
    const max = core.getParameterMaximumValue(i)
    const def = core.getParameterDefaultValue(i)
    return { id, min, max, def, half: Math.min(max - def, def - min) }
  }
  const P = {
    angleX: range('ParamAngleX'),
    angleY: range('ParamAngleY'),
    angleZ: range('ParamAngleZ'),
    eyeX: range('ParamEyeBallX'),
    eyeY: range('ParamEyeBallY'),
    eyeL: range('ParamEyeLOpen'),
    eyeR: range('ParamEyeROpen'),
    mouth: range('ParamMouthOpenY'),
    mouthForm: range('ParamMouthForm'),
    eyeLSmile: range('ParamEyeLSmile'),
    eyeRSmile: range('ParamEyeRSmile'),
    browL: range('ParamBrowLY'),
    browR: range('ParamBrowRY'),
    sweat: range('Param9'), // 水滴开关
    tongue: range('Param10'), // 吐舌
  }
  const set = (p, v) => p && core.setParameterValueById(p.id, Math.max(p.min, Math.min(p.max, v)))

  // The model's own size, measured once in its rest pose. Measuring again on
  // every resize picked up the sway and made the size jump.
  model.scale.set(1)
  const baseW = model.width
  const baseH = model.height
  // Size the canvas to the window first, then place the model in it. (Relying
  // on Pixi's resizeTo left the canvas a frame behind the window: the model was
  // laid out for the old size and came out squashed with its bottom cut off.)
  function fit() {
    const W = window.innerWidth
    const H = window.innerHeight
    if (!W || !H) return
    app.renderer.resize(W, H)
    fitS = Math.min(W / baseW, H / baseH) * 0.88
    place(1)
  }
  // Where the figure's feet are, as a share of the model's height: the
  // canvas runs on below them. Read from the drawn meshes at rest.
  let feet = 1
  let crown = 0 // and the top of the head
  {
    const im = model.internalModel
    let y1 = -Infinity
    for (let i = 0; i < im.getDrawableIDs().length; i++) {
      const v = im.getDrawableVertices(i)
      for (let j = 1; j < v.length; j += 2) y1 = Math.max(y1, im.localTransform.apply(new PIXI.Point(0, v[j])).y)
    }
    if (y1 > 0 && y1 <= baseH) feet = y1 / baseH
    let y0 = Infinity
    for (let i = 0; i < im.getDrawableIDs().length; i++) {
      const v = im.getDrawableVertices(i)
      for (let j = 1; j < v.length; j += 2) y0 = Math.min(y0, im.localTransform.apply(new PIXI.Point(0, v[j])).y)
    }
    if (y0 >= 0 && y0 < y1) crown = y0 / baseH
  }
  // Where the gear goes, read once from the rest pose (so it never follows the
  // sway): just right of the head, the rightmost point of the top quarter.
  let gearRest = null
  {
    const im = model.internalModel
    const top = crown * baseH, end = top + (feet - crown) * baseH * 0.25
    let x1 = -Infinity
    for (let i = 0; i < im.getDrawableIDs().length; i++) {
      const v = im.getDrawableVertices(i)
      for (let j = 0; j < v.length; j += 2) {
        const p = im.localTransform.apply(new PIXI.Point(v[j], v[j + 1]))
        if (p.y >= top && p.y <= end) x1 = Math.max(x1, p.x)
      }
    }
    if (x1 > 0) gearRest = { x: x1 / baseW, y: (top + (end - top) * 0.35) / baseH }
  }
  // The gear's spot in the window, for the figure at rest at this size.
  gearSpot = () => {
    if (!gearRest) return null
    const s = fitS
    const x0 = (window.innerWidth - baseW * s) / 2
    const y0 = ground() - baseH * feet * s
    return { x: x0 + gearRest.x * baseW * s, y: y0 + gearRest.y * baseH * s }
  }
  // Scaled by k about the feet (the knock leans in this way), kx/ky more each
  // way (the bounce's squash, flat on the ground) and lifted by up px. The
  // feet stay where they rest whatever the size.
  let fitS = 1
  const ground = () => window.innerHeight - baseH * fitS * (1 - feet)
  function place(k, kx = 1, ky = 1, up = 0) {
    const s = fitS * k
    model.scale.set(s * kx, s * ky)
    model.x = (window.innerWidth - baseW * s * kx) / 2
    model.y = ground() - baseH * feet * s * ky - up
  }
  fit()
  window.addEventListener('resize', () => {
    fit()
    placeGear()
  })
  modelReady = true
  setTimeout(placeGear, 300) // after the first frames are drawn
  // Belt and braces: a resize while hidden or mid-zoom can skip the event.
  app.ticker.add(() => {
    if (app.screen.width !== window.innerWidth || app.screen.height !== window.innerHeight) fit()
  })

  // The eyes tell where the head is on screen (the strokes sit beside it).
  const im = model.internalModel

  // DA's left side, as drawn, runs almost straight down from the elbow with a
  // small notch where the arm meets the belly; the right side is a round
  // curve. Before each frame is drawn, the left edge of the meshes that draw
  // that side (the belly, and the arm-and-side piece over it) is eased out a
  // little: the notch filled, the side gently rounded. SIDE gives how
  // far, by height (shares of the window: top to bottom, and of its width);
  // the push fades in from the edge, so the fabric is not stretched.
  const SIDE = [[0.39, 0], [0.415, 0.007], [0.43, 0.015], [0.444, 0.0163], [0.46, 0.013], [0.487, 0.0078], [0.51, 0.0063],
    [0.545, 0.007], [0.575, 0.0085], [0.6, 0.0106], [0.63, 0.0075], [0.66, 0.0053], [0.69, 0.0039], [0.72, 0.002], [0.75, 0]]
  const sideAt = fy => {
    if (fy <= SIDE[0][0] || fy >= SIDE[SIDE.length - 1][0]) return 0
    let i = 1
    while (SIDE[i][0] < fy) i++
    const [y0, x0] = SIDE[i - 1], [y1, x1] = SIDE[i]
    return x0 + ((x1 - x0) * (fy - y0)) / (y1 - y0)
  }
  const sides = ['ArtMesh', 'ArtMesh5'].map(id => ({ i: im.getDrawableIDs().indexOf(id), delta: null, last: null, logo: null })).filter(m => m.i >= 0)
  // The logo's part of the belly mesh: full weight on the logo, fading out
  // over the fabric around it.
  function moveLogo(m, v) {
    if (!m.logo) {
      const uv = im.coreModel.getDrawableVertexUvs(m.i)
      m.logo = new Float32Array(v.length / 2)
      for (let j = 0; j < m.logo.length; j++) {
        const d = Math.hypot((uv[2 * j] - LOGO_UV.u) / LOGO_UV.ru, (uv[2 * j + 1] - LOGO_UV.v) / LOGO_UV.rv)
        m.logo[j] = d < 1.05 ? 1 : d < 1.9 ? 0.5 + 0.5 * Math.cos((Math.PI * (d - 1.05)) / 0.85) : 0
      }
    }
    if (Math.abs(logoFx.s - 1) < 1e-4 && Math.abs(logoFx.rot) < 1e-4) return
    let cx = 0, cy = 0, n = 0
    for (let j = 0; j < m.logo.length; j++) if (m.logo[j] === 1) { cx += v[2 * j]; cy += v[2 * j + 1]; n++ }
    if (!n) return
    cx /= n; cy /= n
    const c = Math.cos(logoFx.rot) * logoFx.s, sn = Math.sin(logoFx.rot) * logoFx.s
    for (let j = 0; j < m.logo.length; j++) {
      const w = m.logo[j]
      if (!w) continue
      const x = v[2 * j] - cx, y = v[2 * j + 1] - cy
      v[2 * j] += w * (cx + x * c - y * sn - v[2 * j])
      v[2 * j + 1] += w * (cy + x * sn + y * c - v[2 * j + 1])
    }
  }
  const drawModel = im.draw.bind(im)
  im.draw = gl => {
    const W = window.innerWidth, H = window.innerHeight
    // the live arrays are in the model's own units, centred, y up
    const ppu = im.pixelsPerUnit, ow = im.originalWidth / 2, oh = im.originalHeight / 2
    const at = (x, y) => model.toGlobal(im.localTransform.apply(new PIXI.Point(x * ppu + ow, -y * ppu + oh)))
    for (const m of sides) try {
      const v = im.coreModel.getDrawableVertices(m.i) // the live array (the model's own copy is a copy)
      if (!m.delta) {
        // worked out once, from the pose as first drawn
        const pts = []
        for (let j = 0; j < v.length; j += 2) pts.push(at(v[j], v[j + 1]))
        m.delta = new Float32Array(v.length)
        for (let j = 0; j < pts.length; j++) {
          const p = pts[j]
          const push = sideAt(p.y / H) * W
          if (!push) continue
          let edge = Infinity
          for (const q of pts) if (Math.abs(q.y - p.y) < H * 0.025) edge = Math.min(edge, q.x)
          const k = push * Math.exp(-Math.max(0, p.x - edge) / (W * 0.05))
          const unit = at(v[2 * j] + 1, v[2 * j + 1]).x - p.x // screen px per mesh unit, sideways
          if (unit) m.delta[2 * j] = -k / unit
        }
      }
      if (!m.last || m.last.length !== v.length || m.last.some((x, j) => x !== v[j])) {
        for (let j = 0; j < v.length; j += 2) v[j] += m.delta[j]
        if (m.i === sides[0].i) moveLogo(m, v)
        m.last = Float32Array.from(v)
      }
    } catch {}
    drawModel(gl)
  }
  const eyes = ['ArtMesh9', 'ArtMesh10'].map(id => im.getDrawableIDs().indexOf(id)).filter(i => i >= 0)
  function headOnScreen() {
    if (!eyes.length) return null
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
    for (const i of eyes) {
      const v = im.getDrawableVertices(i)
      for (let j = 0; j < v.length; j += 2) {
        const p = model.toGlobal(im.localTransform.apply(new PIXI.Point(v[j], v[j + 1])))
        x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y)
      }
    }
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0 }
  }
  // The mouth on screen: its meshes' box (for the bubble-gum bubble).
  const mouthMeshes = ['ArtMesh6', 'ArtMesh7', 'ArtMesh8'].map(id => im.getDrawableIDs().indexOf(id)).filter(i => i >= 0)
  function mouthOnScreen() {
    if (!mouthMeshes.length) return null
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
    for (const i of mouthMeshes) {
      const v = im.getDrawableVertices(i)
      for (let j = 0; j < v.length; j += 2) {
        const p = model.toGlobal(im.localTransform.apply(new PIXI.Point(v[j], v[j + 1])))
        x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y)
      }
    }
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0 }
  }
  function drawKnockMarks(tap) {
    marks.clear()
    const k = Math.min(1, tap)
    if (k < 0.05) return
    const h = headOnScreen()
    if (!h) return
    const r0 = h.w * 1.05, r1 = h.w * (1.05 + 0.3 * k)
    marks.lineStyle({ width: Math.max(2, h.w * 0.045), color: 0xffe08a, alpha: k, cap: PIXI.LINE_CAP.ROUND })
    for (const side of [-1, 1])
      for (const deg of [-28, 0, 28]) {
        const a = (deg * Math.PI) / 180
        marks.moveTo(h.x + side * r0 * Math.cos(a), h.y + r0 * Math.sin(a))
        marks.lineTo(h.x + side * r1 * Math.cos(a), h.y + r1 * Math.sin(a))
      }
  }

  // The idle acts' drawings: hummed notes, the bubble-gum bubble.
  function drawIdle(dt) {
    idleFx.clear()
    if (!idleAct || idleK < 0.02) return
    const h = headOnScreen()
    if (!h) return
    const W = h.w, K = idleK, t = idleAct.t
    if (idleAct.kind === 'hum') {
      for (let i = idleAct.notes.length - 1; i >= 0; i--) {
        const n = idleAct.notes[i]
        const k = (n.t += dt) / 2.4
        if (k >= 1) { idleAct.notes.splice(i, 1); continue }
        const size = W * (0.14 + 0.16 * k)
        const x = h.x + n.side * W * (0.7 + 0.45 * k) + Math.sin(k * 7) * W * 0.06
        const y = h.y - W * (0.1 + 1.1 * k)
        const al = Math.min(1, k * 7) * Math.min(1, (1 - k) / 0.35) * K
        // a quaver: a tilted oval head, a stem, a flag
        for (const [w, col] of [[size * 0.32, 0x283070], [size * 0.18, 0xffffff]]) {
          idleFx.lineStyle({ width: w, color: col, alpha: al, cap: PIXI.LINE_CAP.ROUND, join: PIXI.LINE_JOIN.ROUND })
          idleFx.moveTo(x + size * 0.28, y)
          idleFx.lineTo(x + size * 0.28, y - size * 1.05)
          idleFx.lineTo(x + size * 0.68, y - size * 0.72)
        }
        idleFx.lineStyle({ width: size * 0.14, color: 0x283070, alpha: al })
        idleFx.beginFill(0xffffff, al)
        idleFx.drawEllipse(x, y + size * 0.05, size * 0.34, size * 0.25)
        idleFx.endFill()
      }
    } else if (idleAct.kind === 'gum') {
      const mo = mouthOnScreen()
      const mx = mo ? mo.x : h.x + W * 0.05, my = mo ? mo.y : h.y + W * 0.38 // the lips
      if (t < 3.3) {
        const g = smooth((t - 0.3) / 3)
        // each breath in puffs it a little more (a slight pulse on the swell)
        const puff = 1 + 0.06 * Math.max(0, Math.sin(t * 5.5))
        const r = W * (0.04 + 0.4 * g) * puff * K
        if (r > 1) {
          // grows out of the lips: its back stays at the mouth, it swells
          // forward and a little down, over the chin
          const cy = my + r * 0.45
          idleFx.lineStyle({ width: Math.max(1.5, W * 0.02), color: 0xff6fb5, alpha: 0.9 * K })
          idleFx.beginFill(0xff9fd0, 0.82 * K)
          idleFx.drawEllipse(mx, cy, r * 1.06, r)
          idleFx.endFill()
          idleFx.lineStyle(0)
          idleFx.beginFill(0xffffff, 0.7 * K)
          idleFx.drawEllipse(mx - r * 0.38, cy - r * 0.42, r * 0.24, r * 0.14)
          idleFx.endFill()
        }
      } else {
        // popped: bits flying out, and some of it stuck on the face a while
        const q = (t - 3.3) / 0.25
        if (q < 1) {
          idleFx.lineStyle({ width: Math.max(1.5, W * 0.035), color: 0xff7fbf, alpha: (1 - q) * K, cap: PIXI.LINE_CAP.ROUND })
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2
            const r0 = W * (0.3 + 0.25 * q), r1 = r0 + W * 0.1
            idleFx.moveTo(mx + Math.cos(a) * r0, my + W * 0.15 + Math.sin(a) * r0)
            idleFx.lineTo(mx + Math.cos(a) * r1, my + W * 0.15 + Math.sin(a) * r1)
          }
        }
        const stuck = Math.min(1, (idleAct.len - t) / 0.8) * K
        idleFx.lineStyle(0)
        idleFx.beginFill(0xff9fd0, 0.85 * stuck)
        // stuck round the mouth and on the chin, a blob up on one cheek
        idleFx.drawEllipse(mx, my + W * 0.04, W * 0.36, W * 0.14)
        idleFx.drawEllipse(mx + W * 0.3, my - W * 0.08, W * 0.11, W * 0.08)
        idleFx.drawEllipse(mx - W * 0.33, my + W * 0.06, W * 0.09, W * 0.07)
        idleFx.endFill()
      }
    }
  }

  // Asleep: the Zs and the nose bubble, placed by the eyes.
  function drawSleep(dt, asleep, hideBubble = false, popAt = -1) {
    dream.clear()
    if (sleepK < 0.02 && !zs.length) return
    const h = headOnScreen()
    if (!h) return
    const W = h.w
    // the Zs: one now and then while asleep; each rises up and out to the side
    // of the drooped head, swaying, growing, fading in and then out
    zNext -= dt
    if (asleep && sleepK > 0.6 && zNext <= 0) {
      zs.push({ t: 0 })
      zNext = SLEEP.zEvery
    }
    for (let i = zs.length - 1; i >= 0; i--) {
      const z = zs[i]
      z.t += dt * (asleep ? 1 : 2.5) // waking blows them away quicker
      const k = z.t / SLEEP.zLife
      if (k >= 1) { zs.splice(i, 1); continue }
      const size = W * (0.18 + 0.42 * k)
      const x = h.x + W * (0.6 + 1.3 * k) + Math.sin(k * Math.PI * 2.2) * W * 0.12
      const y = h.y - W * (0.35 + 1.7 * k)
      const alpha = Math.min(1, k * 8) * Math.min(1, (1 - k) / 0.35)
      const rot = -0.25 + 0.15 * Math.sin(k * 5)
      const pts = [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]].map(([a, b]) => {
        const c = Math.cos(rot), s = Math.sin(rot)
        return [x + size * (a * c - b * s), y + size * (a * s + b * c)]
      })
      for (const [w, col, al] of [[0.3, 0x283070, 0.85], [0.17, 0xffffff, 1]]) {
        dream.lineStyle({ width: size * w, color: col, alpha: alpha * al, cap: PIXI.LINE_CAP.ROUND, join: PIXI.LINE_JOIN.ROUND })
        dream.moveTo(pts[0][0], pts[0][1])
        for (const p of pts.slice(1)) dream.lineTo(p[0], p[1])
      }
    }
    // the bubble: at the nose, below and right of the eyes; swells with each
    // breath out, grows a little each breath, pops every few breaths
    const b = sleepT / SLEEP.breath
    const n = Math.floor(b) % SLEEP.popEvery
    const f = b % 1
    const nx = h.x + W * 0.08
    const ny = h.y + W * 0.3
    dream.lineStyle(0)
    const popped = popAt >= 0 ? popAt : n === SLEEP.popEvery - 1 && f > 0.55 ? (f - 0.55) / 0.2 : -1
    if (popAt < 0 && (sleepK < 0.5 || hideBubble)) return
    if (popped >= 0) {
      // popped: a few drops flying out, then nothing till the next breath
      const p = popped
      if (p < 1) {
        dream.lineStyle({ width: Math.max(1.5, W * 0.025), color: 0xdff2ff, alpha: 1 - p, cap: PIXI.LINE_CAP.ROUND })
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2
          const r0 = W * (0.1 + 0.12 * p), r1 = r0 + W * 0.06
          dream.moveTo(nx + W * 0.1 + Math.cos(a) * r0, ny + Math.sin(a) * r0)
          dream.lineTo(nx + W * 0.1 + Math.cos(a) * r1, ny + Math.sin(a) * r1)
        }
      }
      return
    }
    // (in a snooze, which is short, it grows faster)
    const grow = napping ? Math.min(1, sleepT / 4.5) : (n + f) / SLEEP.popEvery
    const r = W * (0.05 + 0.16 * grow + 0.06 * (0.5 - 0.5 * Math.cos(f * Math.PI * 2))) * Math.min(1, (sleepK - 0.5) * 4)
    const cx = nx + r * 0.9
    const cy = ny + r * 0.15
    dream.beginFill(0xbfe3ff, 0.32)
    dream.lineStyle({ width: Math.max(1.5, W * 0.02), color: 0xeaf7ff, alpha: 0.9 })
    dream.drawCircle(cx, cy, r)
    dream.endFill()
    dream.lineStyle(0)
    dream.beginFill(0xffffff, 0.85)
    dream.drawEllipse(cx - r * 0.35, cy - r * 0.4, r * 0.22, r * 0.14)
    dream.endFill()
  }

  let last = performance.now()
  model.internalModel.on('afterMotionUpdate', () => {
    const now = performance.now()
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now

    // Ease towards the target level so changes never jump.
    const target = LEVELS[level]
    amp = lerp(amp, Math.min(1.25, target.amp * fx.strength), 1 - Math.pow(0.02, dt))
    hz = lerp(hz, target.hz * fx.speed, 1 - Math.pow(0.05, dt))
    phase += Math.PI * 2 * hz * dt
    const ease = k => 1 - Math.pow(k, dt)
    tilt = lerp(tilt, fx.tilt ? target.tilt : 0, ease(0.05))
    nod = lerp(nod, fx.tilt ? target.nod : 0, ease(0.05))
    mouthK = lerp(mouthK, fx.mouth ? target.mouth : 0.08, ease(0.01))
    smileK = lerp(smileK, fx.smile ? target.smile : 0, ease(0.02))

    const a = amp
    const s1 = Math.sin(phase)
    const s2 = Math.sin(phase * 2 + 0.6)
    const s3 = Math.sin(phase + 1.3)
    // A party is a happy hop: quick nods on top of the sway.
    const hop = target.party && fx.hop ? Math.abs(Math.sin(phase * 1.5)) : 0
    // Waiting for a click: lean in and knock twice now and then.
    knockT = target.knock ? knockT + dt : 0
    knockK = lerp(knockK, target.knock ? 1 : 0, ease(0.02))
    let lean = 0
    let tap = 0
    if (target.knock && knockT > KNOCK.first) {
      const c = (knockT - KNOCK.first) % KNOCK.period
      if (c < KNOCK.len) {
        lean = Math.sin((Math.PI * c) / KNOCK.len)
        for (const u of KNOCK.taps) tap += Math.max(0, 1 - Math.abs(c - u) / KNOCK.tapW)
      }
    }
    // Still no click: bounce (see BOUNCE).
    const wantHop = target.bounce && fx.hop
    bounceK = lerp(bounceK, wantHop ? 1 : 0, ease(0.004))
    const newHop = () => {
      hop8.phase = 'hop'
      hop8.h = 1 - BOUNCE.vary * Math.random()
      hop8.air = BOUNCE.air * Math.sqrt(hop8.h)
      hop8.side = -hop8.side
    }
    if (!hop8.phase && wantHop) { newHop(); hop8.t = 0 }
    if (hop8.phase) {
      hop8.t += dt
      const len = hop8.phase === 'land' ? BOUNCE.ground : BOUNCE.ground + hop8.air
      if (hop8.t >= len) {
        hop8.t -= len
        if (hop8.phase === 'land') hop8.phase = null
        else if (wantHop) newHop()
        else hop8.phase = 'land'
      }
    }
    let up = 0, kx = 1, ky = 1, air = 0, land = 0, rock = 0
    if (hop8.phase) {
      const g = BOUNCE.ground
      const onGround = hop8.t < g
      // on the ground: squashed fast, let go more slowly
      const t = hop8.t / g
      land = !onGround ? 0 : t < 0.35 ? Math.sin((Math.PI / 2) * (t / 0.35)) : Math.cos((Math.PI / 2) * ((t - 0.35) / 0.65)) ** 2
      // in the air: f runs 0..1 from take-off to landing
      const f = onGround ? 0 : (hop8.t - g) / hop8.air
      air = 4 * f * (1 - f) * hop8.h
      const speed = onGround ? 0 : (1 - 2 * f) ** 4
      const wob = onGround ? 0 : Math.sin(f * Math.PI * 4) * Math.max(0, 1 - f * 2.2) * 0.35
      const sq = BOUNCE.squash * land - BOUNCE.stretch * (speed + wob)
      // leaning furthest at the top, to this hop's side; the head's turn
      // swings the body (and its logo) through the physics, which lags
      rock = onGround ? 0 : hop8.side * Math.sin(Math.PI * f) * hop8.h
      // the volume stays the same: as flat as it gets, so much wider
      ky = 1 - sq
      kx = 1 / Math.sqrt(ky) ** 1.6
      // as high as the window lets the head go (with room for the lean)
      const room = Math.max(0, ground() - baseH * fitS * (feet - crown) - 6) * 0.9
      up = Math.min(BOUNCE.height * window.innerHeight, room) * air
    }
    // Asleep: breathing, the chest (and all) rising and falling slowly.
    // A snooze (an idle act) is a short sleep: the same eyes, breaths, Zs and bubble.
    const nap = !!idleAct && idleAct.kind === 'snore' && level === 0 && !poke && idleAct.t > 0.2 && idleAct.t < SNORE_WAKE
    const asleep = !!target.sleep || nap
    napping = nap && !target.sleep
    sleepK = lerp(sleepK, asleep ? 1 : 0, ease(asleep ? 0.25 : 0.0005))
    sleepT = asleep ? sleepT + dt : 0
    const breath = Math.sin((sleepT / SLEEP.breath) * Math.PI * 2 - Math.PI / 2) // -1 in, 1 out
    if (sleepK > 0.002) {
      ky *= 1 + 0.018 * breath * sleepK
      kx *= 1 - 0.01 * breath * sleepK
    }
    // The logo while it works (see LOGO): squeezed on each beat of the sway.
    const work = level >= 1 && level <= 4 ? [0, 0.6, 0.8, 1, 1.25][level] : 0
    logoK = lerp(logoK, work, ease(0.1))
    const beat = Math.max(0, Math.sin(phase * 2)) ** 3
    logoFx.s = 1 - LOGO.squeeze * logoK * beat
    logoFx.rot = LOGO.turn * logoK * Math.sin(phase + 0.4)

    // A poke (see POKE): what it does to the figure this frame.
    const pk = { k: 1, kx: 1, ky: 1, ax: 0, ay: 0, az: 0, squeeze: 0, smile: 0, cross: 0, wake: 0, lookX: 0, look: 0, brow: 0, winkR: 0, mouthW: 0, mouthTo: 0, lidK: 1 }
    if (poke && (poke.t += dt) > poke.len) {
      if (poke.mood === 'sleep') sleepT = 0 // a new bubble, from small
      poke = null
    }
    if (poke) {
      const t = poke.t
      if (poke.face) {
        // on the face: the head jerks back and away, the eyes squeeze shut
        const r = t < 0.07 ? t / 0.07 : Math.exp(-(t - 0.07) * 5)
        pk.ay -= 0.9 * r
        pk.az -= poke.side * 0.45 * r
        pk.k = 1 - 0.03 * r
        pk.squeeze = env(t, 0.05, 0.4, 0.18)
      } else {
        // on the belly: pressed in, then a jelly wobble; it turns away from
        // the finger and swings back, and the logo swings with it
        const j = Math.exp(-t * 4.2) * Math.sin(t * 21)
        pk.kx = 1 + 0.075 * j
        pk.ky = 1 - 0.075 * j
        const turn = Math.exp(-t * 3.2) * Math.cos(t * 10)
        pk.ax -= poke.side * 0.6 * turn
        pk.ay += 0.35 * j
        pk.squeeze = 0.6 * env(t, 0.05, 0.2, 0.2)
      }
      if (poke.mood === 'idle') {
        // a happy, giggly smile
        pk.smile = env(t, 0.18, 1.6, 0.5)
        pk.az += Math.sin(t * 18) * 0.12 * env(t, 0.2, 0.9, 0.3) // a little giggle
      } else if (poke.mood === 'work') {
        // a sideways look at you, brows down, mouth pressed shut; then back to it
        pk.cross = env(t, 0.12, 1.35, 0.4)
        pk.look = pk.cross
      } else {
        // asleep: a jolt, eyes wide, the bubble pops; a look left and right;
        // two heavy blinks; eyes slowly closing; asleep again
        const jolt = t < 0.08 ? t / 0.08 : Math.exp(-(t - 0.08) * 7)
        pk.ky *= 1 + 0.06 * jolt
        pk.kx *= 1 - 0.03 * jolt
        pk.wake = t < 0.1 ? t / 0.1 : t < 2 ? 1 : t < 2.9 ? 0.55 : Math.max(0, 0.55 * (1 - (t - 2.9) / 1.6))
        if (t > 2.05 && t < 2.9) pk.wake *= Math.abs(Math.cos(((t - 2.05) / 0.85) * Math.PI * 2)) // two blinks
        pk.lookX = t > 0.35 && t < 1.85 ? Math.sin(((t - 0.35) / 1.5) * Math.PI * 2) * 0.85 : 0
        pk.look = 1
        pk.brow = env(t, 0.1, 1.9, 0.6)
      }
    }
    // Idle acts (see IDLE): one now and then, the plain sway in between.
    if (level === 0 && !poke) {
      if (!idleAct && (idleWait -= dt) <= 0) {
        const kinds = Object.keys(IDLE.len).filter(k => k !== idleLast)
        startIdle(kinds[Math.floor(Math.random() * kinds.length)])
      }
    }
    idleK = lerp(idleK, idleAct && level === 0 && !poke ? 1 : 0, ease(idleAct && level === 0 ? 1e-6 : 1e-4))
    if (idleAct) {
      const t = (idleAct.t += dt)
      if (t > idleAct.len || (level !== 0 && idleK < 0.02)) {
        idleAct = null
        idleWait = IDLE.gapMin + Math.random() * (IDLE.gapMax - IDLE.gapMin)
      }
    }
    if (idleAct) {
      const t = idleAct.t, K = idleK
      pk.look = Math.max(pk.look, K)
      if (idleAct.kind === 'look') {
        // eyes to one side, the head after them; to the other; back to you
        const x = -smooth((t - 0.2) / 0.5) + 2 * smooth((t - 1.3) / 0.6) - smooth((t - 2.5) / 0.6)
        pk.lookX += 0.9 * x * K
        pk.ax += 0.45 * x * K
        pk.az += 0.12 * x * K
        pk.brow = Math.max(pk.brow, 0.4 * env(t, 0.3, 2.6, 0.5) * K)
      } else if (idleAct.kind === 'wink') {
        // the right eye shut quickly, a smile, the head tipped a little
        pk.winkR = env(t, 0.12, 0.42, 0.14) * K
        pk.smile = Math.max(pk.smile, env(t, 0.15, 1.0, 0.4) * K)
        pk.az += 0.18 * env(t, 0.2, 0.9, 0.4) * K
      } else if (idleAct.kind === 'hum') {
        // eyes open as usual; the head bobbing to a beat; notes rise
        const on = env(t, 0.4, idleAct.len - 0.6, 0.6) * K
        pk.ay += 0.22 * Math.sin(t * Math.PI * 2 * 1.6) * on
        pk.az += 0.14 * Math.sin(t * Math.PI * 1.6) * on
        pk.mouthW = on
        pk.mouthTo = 0.22
        if ((idleAct.noteNext -= dt) <= 0 && t < idleAct.len - 1.2) {
          idleAct.notes.push({ t: 0, side: idleAct.notes.length % 2 ? 1 : -1 })
          idleAct.noteNext = 0.65
        }
      } else if (idleAct.kind === 'gum') {
        // lips pursed, blowing: the bubble swells (wobbling) till it pops
        // on its face; eyes wide, brows up; a moment; then it is gone
        const blow = env(t, 0.3, 3.3, 0.05) * K
        pk.mouthW = blow
        pk.mouthTo = 0.12
        const popped = t > 3.3 ? env(t - 3.3, 0.05, 0.6, 0.6) * K : 0
        pk.brow = Math.max(pk.brow, popped)
        pk.squeeze = Math.max(pk.squeeze, t > 3.3 && t < 3.45 ? 0.9 * K : 0)
        pk.k *= 1 - 0.02 * (t > 3.3 ? Math.exp(-(t - 3.3) * 6) : 0)
      } else if (idleAct.kind === 'snore') {
        // dozing off: head drooping to one side (eyes, breaths, Zs and the
        // nose bubble come from the sleep, see nap); the bubble pops: a
        // jolt, eyes wide, brows up, a look left and right; back to normal
        const droop = env(t, 1.2, SNORE_WAKE, 0.25) * K
        pk.az += 0.38 * droop
        pk.ay -= 0.3 * droop
        const w = t - SNORE_WAKE
        if (w > 0) {
          const jolt = w < 0.08 ? w / 0.08 : Math.exp(-(w - 0.08) * 7)
          pk.ky *= 1 + 0.06 * jolt * K
          pk.kx *= 1 - 0.03 * jolt * K
          pk.wake = Math.max(pk.wake, (w < 0.1 ? w / 0.1 : 1) * K)
          pk.brow = Math.max(pk.brow, env(w, 0.1, 1.0, 0.5) * K)
          pk.lookX += (w > 0.3 && w < 1.5 ? Math.sin(((w - 0.3) / 1.2) * Math.PI * 2) * 0.8 : 0) * K
        }
      }
    }
    place((1 + KNOCK.lean * lean + KNOCK.tapLean * tap) * pk.k, kx * pk.kx, ky * pk.ky, up)
    drawIdle(dt)
    drawKnockMarks(tap)
    const sleepPoke = poke && poke.mood === 'sleep' ? poke.t : -1
    const napWake = idleAct && idleAct.kind === 'snore' ? idleAct.t - SNORE_WAKE : -1
    const popAt = sleepPoke >= 0 ? (sleepPoke < 0.25 ? sleepPoke / 0.25 : -1) : napWake >= 0 && napWake < 0.25 ? napWake / 0.25 : -1
    drawSleep(dt, asleep && pk.wake < 0.2, sleepPoke >= 0 || napWake >= 0, popAt)
    // the poke's ripple: two rings spreading out from the finger, like on glass
    ripple.clear()
    if (poke && poke.t < 0.6) {
      for (const d of [0, 0.12]) {
        const q = (poke.t - d) / 0.45
        if (q <= 0 || q >= 1) continue
        const r = poke.w * (0.15 + 0.7 * q)
        ripple.lineStyle({ width: Math.max(1.5, poke.w * 0.035 * (1 - q)), color: 0xd8ecff, alpha: 0.85 * (1 - q) })
        ripple.drawEllipse(poke.x, poke.y, r, r * 0.7)
      }
    }
    shadow.clear()
    if (hop8.phase) {
      const w = baseW * fitS * (0.62 - 0.22 * air)
      shadow.beginFill(0x000000, 0.32 - 0.16 * air)
      shadow.drawEllipse(window.innerWidth / 2, ground(), w / 2, w * 0.06)
      shadow.endFill()
    }
    // 夸张 can ask for more than the head can turn. A hard clamp would hold the
    // head at the edge and then snap back; soft() bends into the edge instead.
    // Below 80% of the range it changes nothing.
    if (P.angleX) set(P.angleX, P.angleX.def + P.angleX.half * soft(a * s1 + rock * BOUNCE.rock * 0.8 + pk.ax))
    if (P.angleZ) set(P.angleZ, P.angleZ.def + P.angleZ.half * soft(a * 0.85 * s3 + tilt * (1 - 0.8 * pk.wake) + rock * BOUNCE.rock * 0.65 + pk.az))
    if (P.angleY) set(P.angleY, P.angleY.def + P.angleY.half * soft(a * 0.35 * s2 + nod + hop * 0.6 + lean * 0.35 + tap * 0.5 + air * 0.35 - land * 0.8 + breath * 0.08 * sleepK + pk.ay - nod * 0.8 * pk.wake))
    // Eyes wander with the sway; they look straight out while waiting or off.
    // (Always set: the model keeps last frame's values otherwise.)
    const roam = fx.eyes && !target.wait ? a * (1 - pk.look) : 0
    if (P.eyeX) set(P.eyeX, P.eyeX.def + P.eyeX.half * (roam * 0.6 * Math.sin(phase - 0.8) + pk.lookX))
    if (P.eyeY) set(P.eyeY, P.eyeY.def + P.eyeY.half * roam * 0.25 * s2)

    // Mouth opens wider the busier it gets.
    const mo = mouthK * (1 - 0.85 * pk.cross) * (1 - 0.6 * pk.wake)
    if (P.mouth) set(P.mouth, P.mouth.min + (P.mouth.max - P.mouth.min) * (mo + (pk.mouthTo - mo) * pk.mouthW))
    // The smile, the way the model's author drives it: eye smile 0..1 and the
    // mouth form from neutral up to its widest, together. Brows lift a little.
    // (Always set: the model keeps last frame's values otherwise.)
    const sm = Math.max(smileK, pk.smile)
    if (P.mouthForm) {
      const plain = fx.smile && (target.party || level === 0) // the original smile
      const form = plain ? P.mouthForm.max : P.mouthForm.def + (P.mouthForm.max - P.mouthForm.def) * sm
      set(P.mouthForm, form + (P.mouthForm.min - form) * 0.8 * pk.cross) // pressed into a line
    }
    for (const p of [P.eyeLSmile, P.eyeRSmile]) if (p) set(p, p.def + (p.max - p.def) * sm)
    // ...and lift high while it waits for a click (eyebrows up: "well?")
    for (const p of [P.browL, P.browR]) if (p) {
      const up = p.def + (p.max - p.def) * Math.min(1, 0.35 * sm + 0.7 * Math.max(knockK, bounceK, pk.brow))
      set(p, up + (p.min - up) * pk.cross) // annoyed: brows down
    }
    // Sweat when working hard; tongue out in a frenzy.
    if (P.sweat) set(P.sweat, fx.sweat && target.sweat ? P.sweat.max : P.sweat.min)
    if (P.tongue) set(P.tongue, fx.tongue && target.tongue ? P.tongue.max : P.tongue.min)

    // Blink every few seconds (the model ships no blink of its own).
    if (blinkT < 0 && now > blinkAt && fx.blink) blinkT = 0
    let open = 1
    if (blinkT >= 0) {
      blinkT += dt
      const k = blinkT / 0.16
      open = k < 0.5 ? 1 - k * 2 : Math.min(1, (k - 0.5) * 2)
      if (k >= 1) {
        blinkT = -1
        blinkAt = now + 2200 + Math.random() * 3800
      }
    }
    // Smiling eyes narrow into crescents; keep them from opening wide at the
    // same time, which would push the lids through each other.
    const lid = open * (1 - 0.5 * sm) * (1 - sleepK * (1 - pk.wake)) * (1 - pk.squeeze) * pk.lidK
    if (P.eyeL) set(P.eyeL, P.eyeL.min + (P.eyeL.max - P.eyeL.min) * lid)
    if (P.eyeR) set(P.eyeR, P.eyeR.min + (P.eyeR.max - P.eyeR.min) * lid * (1 - pk.winkR))
  })

  // After physics, before drawing: hold back what is switched off. The head
  // angles have already fed the physics, so the body still moves without them.
  const BODY = ['ParamBodyAngleX', 'ParamBodyAngleY', 'ParamBodyAngleZ', 'Param2', 'Param3'].map(range).filter(Boolean)
  model.internalModel.on('beforeModelUpdate', () => {
    if (!fx.head) for (const p of [P.angleX, P.angleY, P.angleZ]) if (p) set(p, p.def)
    if (!fx.body) for (const p of BODY) set(p, p.def)
  })
})().catch(e => {
  document.body.style.background = 'rgba(200,40,40,.85)'
  document.body.style.color = '#fff'
  document.body.style.font = '12px sans-serif'
  document.body.textContent = 'DA 加载失败：' + (e && e.message ? e.message : e)
  console.error(e)
})

// ---- only the figure itself takes the mouse -------------------------------------
// The window is a rectangle, but clicks on its empty corners go through to
// whatever is behind it (main.js lets them pass and forwards the mouse moves
// here). Each move reads the drawn pixels under the cursor: on the figure, the
// window takes the mouse (drag, wheel, right-click) and the gear shows.
let modelReady = false
let over = false
let lastX = -1
let lastY = -1
const gear = document.getElementById('gear')
const px = new Uint8Array(4)
let modelAt = () => false // set once the model is loaded
// Only the orange figure itself counts, at any size: its own drawn pixels.
function onModel(x, y) {
  if (!modelReady || x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) return false
  // Two pixels of slack, so thin edges (hair, fingers) can still be grabbed.
  const d = 2
  return [[0, 0], [d, 0], [-d, 0], [0, d], [0, -d]].some(([dx, dy]) => modelAt(x + dx, y + dy))
}
// Near the gear (it sits just off the figure's edge): the way to it.
function nearGear(x, y) {
  const b = gear.getBoundingClientRect()
  return Math.hypot(x - (b.left + b.width / 2), y - (b.top + b.height / 2)) < 70
}
function setOver(on) {
  if (on === over) return
  if (on) placeGear()
  over = on
  document.body.classList.toggle('over', on)
  buddy.hover(on)
}
let leaveTimer = null
function track(x, y, target) {
  lastX = x
  lastY = y
  if (dragging) return
  const on = target === gear || onModel(x, y)
  if (on) {
    clearTimeout(leaveTimer)
    leaveTimer = null
    setOver(true)
  } else if (over && !nearGear(x, y)) {
    // Off the figure, and not on the way to the gear: let go at once, so the
    // empty corners never take a click or a drag.
    clearTimeout(leaveTimer)
    leaveTimer = null
    setOver(false)
  } else if (over && !leaveTimer) {
    // A short grace period: the gear sits just off the figure's edge.
    leaveTimer = setTimeout(() => {
      leaveTimer = null
      if (!dragging && !(gear.matches(':hover') || onModel(lastX, lastY))) setOver(false)
    }, 350)
  }
}
window.addEventListener('mousemove', e => track(e.clientX, e.clientY, e.target))
function left() {
  lastX = lastY = -1
  clearTimeout(leaveTimer)
  leaveTimer = null
  if (!dragging) setOver(false)
}
document.addEventListener('mouseleave', left)
window.addEventListener('mouseout', e => {
  if (!e.relatedTarget) left()
})
buddy.onLeave(() => {
  // main.js already lets the mouse through; just catch up without re-sending.
  over = false
  document.body.classList.remove('over')
  lastX = lastY = -1
})
// The figure sways under a still cursor: look again now and then.
setInterval(() => {
  if (over && !dragging && lastX >= 0) track(lastX, lastY, gear.matches(':hover') ? gear : null)
}, 300)

// The gear sits by the head, on its right, at one fixed spot (gearSpot: read
// from the rest pose, scaled with the window), so it doesn't follow the sway.
let gearSpot = () => null
function placeGear() {
  if (!modelReady) return
  const g = gearSpot()
  if (!g) return
  const size = 26
  gear.style.left = `${Math.round(Math.max(2, Math.min(window.innerWidth - size - 2, g.x + 2)))}px`
  gear.style.top = `${Math.round(Math.max(2, g.y))}px`
  gear.style.right = 'auto'
}

// ---- drag / zoom / menu -------------------------------------------------------
let dragging = false
// A click that hardly moves and lets go soon is a poke, not a drag.
let press = null
canvas.addEventListener('mousedown', e => {
  if (e.button !== 0 || !over || !onModel(e.offsetX, e.offsetY)) return
  press = { x: e.screenX, y: e.screenY, cx: e.offsetX, cy: e.offsetY, t: performance.now() }
  dragging = true
  canvas.classList.add('dragging')
  buddy.dragStart({ x: e.screenX, y: e.screenY })
})
window.addEventListener('mousemove', e => {
  if (dragging) buddy.dragMove({ x: e.screenX, y: e.screenY })
})
window.addEventListener('mouseup', e => {
  if (press && e.button === 0) {
    const still = Math.hypot(e.screenX - press.x, e.screenY - press.y) < 5 && performance.now() - press.t < 350
    if (still && window.pokeAt) window.pokeAt(press.cx, press.cy)
    press = null
  }
  if (!dragging) return
  dragging = false
  canvas.classList.remove('dragging')
  buddy.dragEnd()
  track(lastX, lastY, null) // dropped: is the cursor still on the figure?
})
canvas.addEventListener('wheel', e => {
  e.preventDefault()
  if (!over || !onModel(e.offsetX, e.offsetY)) return
  buddy.zoom(e.deltaY < 0 ? 1 : -1)
  setTimeout(placeGear, 120)
}, { passive: false })
canvas.addEventListener('contextmenu', e => {
  e.preventDefault()
  if (over && onModel(e.offsetX, e.offsetY)) buddy.menu()
})
document.getElementById('gear').addEventListener('click', e => {
  e.stopPropagation()
  buddy.menu()
})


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
]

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
let blinkAt = performance.now() + 2500
let blinkT = -1

buddy.onLevel(lv => {
  level = Math.max(0, Math.min(LEVELS.length - 1, lv | 0))
})
const caption = document.getElementById('caption')
buddy.onDemo(text => {
  caption.textContent = text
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
  app.stage.addChild(model)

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
    const s = Math.min(W / baseW, H / baseH) * 0.88
    model.scale.set(s)
    model.x = (W - baseW * s) / 2
    model.y = H - baseH * s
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
    // 夸张 can ask for more than the head can turn. A hard clamp would hold the
    // head at the edge and then snap back; soft() bends into the edge instead.
    // Below 80% of the range it changes nothing.
    if (P.angleX) set(P.angleX, P.angleX.def + P.angleX.half * soft(a * s1))
    if (P.angleZ) set(P.angleZ, P.angleZ.def + P.angleZ.half * soft(a * 0.85 * s3 + tilt))
    if (P.angleY) set(P.angleY, P.angleY.def + P.angleY.half * soft(a * 0.35 * s2 + nod + hop * 0.6))
    // Eyes wander with the sway; they look straight out while waiting or off.
    // (Always set: the model keeps last frame's values otherwise.)
    const roam = fx.eyes && level !== 5 ? a : 0
    if (P.eyeX) set(P.eyeX, P.eyeX.def + P.eyeX.half * roam * 0.6 * Math.sin(phase - 0.8))
    if (P.eyeY) set(P.eyeY, P.eyeY.def + P.eyeY.half * roam * 0.25 * s2)

    // Mouth opens wider the busier it gets.
    if (P.mouth) set(P.mouth, P.mouth.min + (P.mouth.max - P.mouth.min) * mouthK)
    // The smile, the way the model's author drives it: eye smile 0..1 and the
    // mouth form from neutral up to its widest, together. Brows lift a little.
    // (Always set: the model keeps last frame's values otherwise.)
    const sm = smileK
    if (P.mouthForm) {
      const plain = fx.smile && (target.party || level === 0) // the original smile
      set(P.mouthForm, plain ? P.mouthForm.max : P.mouthForm.def + (P.mouthForm.max - P.mouthForm.def) * sm)
    }
    for (const p of [P.eyeLSmile, P.eyeRSmile]) if (p) set(p, p.def + (p.max - p.def) * sm)
    for (const p of [P.browL, P.browR]) if (p) set(p, p.def + (p.max - p.def) * 0.35 * sm)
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
    const lid = open * (1 - 0.5 * sm)
    for (const p of [P.eyeL, P.eyeR]) if (p) set(p, p.min + (p.max - p.min) * lid)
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
function opaqueAt(x, y) {
  const gl = app.renderer.gl
  const r = app.renderer.resolution
  const H = gl.drawingBufferHeight
  gl.readPixels(Math.round(x * r), Math.round(H - y * r - 1), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
  return px[3] > 40
}
function onModel(x, y) {
  if (!modelReady || x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) return false
  // A few pixels of slack, so thin edges (hair, fingers) are easy to grab.
  const d = 4
  return [[0, 0], [d, 0], [-d, 0], [0, d], [0, -d]].some(([dx, dy]) => opaqueAt(x + dx, y + dy))
}
function setOver(on) {
  if (on === over) return
  // Place the gear by the head as it is drawn now: it may have been hidden
  // (nothing drawn) when it was last placed, and the figure sways.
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

// The gear sits by the head, on its right: the rightmost drawn pixel in the
// top quarter of the figure.
function placeGear() {
  if (!modelReady) return
  const gl = app.renderer.gl
  const r = app.renderer.resolution
  const W = gl.drawingBufferWidth
  const H = gl.drawingBufferHeight
  const buf = new Uint8Array(W * H * 4)
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf)
  let top = -1
  let bottom = -1
  for (let row = H - 1; row >= 0 && top < 0; row--) for (let x = 0; x < W; x += 2) if (buf[(row * W + x) * 4 + 3] > 40) { top = H - 1 - row; break }
  for (let row = 0; row < H && bottom < 0; row++) for (let x = 0; x < W; x += 2) if (buf[(row * W + x) * 4 + 3] > 40) { bottom = H - 1 - row; break }
  if (top < 0) return
  const headEnd = top + (bottom - top) * 0.25
  let right = 0
  for (let y = top; y <= headEnd; y += 2) {
    const row = H - 1 - y
    for (let x = W - 1; x > right; x--) if (buf[(row * W + x) * 4 + 3] > 40) { right = x; break }
  }
  const size = 26
  const gx = Math.min(window.innerWidth - size - 2, right / r + 2)
  const gy = Math.max(2, top / r + (headEnd - top) / r * 0.35)
  gear.style.left = `${Math.round(gx)}px`
  gear.style.top = `${Math.round(gy)}px`
  gear.style.right = 'auto'
}

// ---- drag / zoom / menu -------------------------------------------------------
let dragging = false
canvas.addEventListener('mousedown', e => {
  if (e.button !== 0 || !over) return
  dragging = true
  canvas.classList.add('dragging')
  buddy.dragStart({ x: e.screenX, y: e.screenY })
})
window.addEventListener('mousemove', e => {
  if (dragging) buddy.dragMove({ x: e.screenX, y: e.screenY })
})
window.addEventListener('mouseup', () => {
  if (!dragging) return
  dragging = false
  canvas.classList.remove('dragging')
  buddy.dragEnd()
  track(lastX, lastY, null) // dropped: is the cursor still on the figure?
})
canvas.addEventListener('wheel', e => {
  e.preventDefault()
  if (!over) return
  buddy.zoom(e.deltaY < 0 ? 1 : -1)
  setTimeout(placeGear, 120)
}, { passive: false })
canvas.addEventListener('contextmenu', e => {
  e.preventDefault()
  if (over) buddy.menu()
})
document.getElementById('gear').addEventListener('click', e => {
  e.stopPropagation()
  buddy.menu()
})


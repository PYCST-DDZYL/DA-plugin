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
  window.addEventListener('resize', fit)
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

// ---- drag / zoom / menu -------------------------------------------------------
let dragging = false
canvas.addEventListener('mousedown', e => {
  if (e.button !== 0) return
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
})
canvas.addEventListener('wheel', e => {
  e.preventDefault()
  buddy.zoom(e.deltaY < 0 ? 1 : -1)
}, { passive: false })
canvas.addEventListener('contextmenu', e => {
  e.preventDefault()
  buddy.menu()
})
document.getElementById('gear').addEventListener('click', e => {
  e.stopPropagation()
  buddy.menu()
})


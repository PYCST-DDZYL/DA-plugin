/* global settings */
// A small settings panel laid out like a phone's: a short home page, and the
// details one or two taps further in.
let state = { fx: {}, scale: 1, scaleMin: 0.5, scaleMax: 1.6 }
const stack = ['home']
const page = document.getElementById('page')
const title = document.getElementById('title')
const back = document.getElementById('back')

const PAGES = {
  home: {
    title: '设置',
    render: () => [
      group([
        link('动作效果', 'motion'),
        link('晃动', 'sway'),
        link('大小与位置', 'size'),
      ]),
      group([link('找回与退出', 'about')]),
    ],
  },
  motion: {
    title: '动作效果',
    render: () => [
      group([
        toggle('转头', 'head'),
        toggle('扭身', 'body'),
        toggle('眨眼', 'blink'),
        toggle('眼珠乱转', 'eyes'),
        toggle('张嘴（越忙张越大）', 'mouth'),
      ]),
      group([link('表情', 'faces')]),
      button('恢复默认效果', () => settings.resetFx()),
    ],
  },
  faces: {
    title: '表情',
    render: () => [
      group([
        toggle('甩汗（快晃以上）', 'sweat'),
        toggle('吐舌（狂晃时）', 'tongue'),
        toggle('笑脸（闲着、做完时）', 'smile'),
        toggle('歪头（等你回复时）', 'tilt'),
        toggle('蹦跳（做完时）', 'hop'),
      ]),
    ],
  },
  sway: {
    title: '晃动',
    render: () => [
      group([
        row('幅度', seg([['温柔', 0.55], ['正常', 1], ['夸张', 1.3]], state.fx.strength, v => settings.setFx({ strength: v }))),
        row('速度', seg([['慢', 0.7], ['正常', 1], ['快', 1.35]], state.fx.speed, v => settings.setFx({ speed: v }))),
      ]),
      button(state.demo ? '停止试晃' : '试晃一遍（7 个状态，约半分钟）', () => settings.demo()),
      note('试晃时小人头上会写着当前是哪个状态。'),
    ],
  },
  size: {
    title: '大小与位置',
    render: () => [
      group([row('大小', stepper())]),
      note('每按一次放大或缩小一点；最大不超过屏幕高度的四成。'),
      button('回到右下角', () => settings.home()),
    ],
  },
  about: {
    title: '找回与退出',
    render: () => [
      note('开 Claude Code 对话时晃晃自动出来，之后一直待在桌面上，切到别的程序也不会藏起来。关掉 Claude 它才跟着退出。'),
      note('找不到它？在 Claude Code 里输入 /DA，或双击桌面上的「叫出晃晃」，它会跳到鼠标所在那块屏幕的右下角。'),
      button('退出晃晃', () => settings.quit(), 'danger'),
      note('退出后，下次开 Claude Code 对话会自动回来。'),
    ],
  },
}

// ---- building blocks ----------------------------------------------------------
function el(tag, cls, text) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text != null) e.textContent = text
  return e
}
function group(rows) {
  const g = el('div', 'group')
  rows.forEach(r => g.appendChild(r))
  return g
}
function row(label, control) {
  const r = el('div', 'row')
  r.appendChild(el('span', 'label', label))
  if (control) r.appendChild(control)
  return r
}
function link(label, to) {
  const r = row(label, el('span', 'chev', '›'))
  r.classList.add('link')
  r.addEventListener('click', () => go(to))
  return r
}
function toggle(label, key) {
  const sw = el('div', 'switch' + (state.fx[key] ? ' on' : ''))
  const r = row(label, sw)
  r.classList.add('link')
  r.addEventListener('click', () => settings.setFx({ [key]: !state.fx[key] }))
  return r
}
function seg(options, value, onPick) {
  const s = el('div', 'seg')
  for (const [label, v] of options) {
    const b = el('button', v === value ? 'on' : '', label)
    b.addEventListener('click', () => onPick(v))
    s.appendChild(b)
  }
  return s
}
function stepper() {
  const s = el('div', 'stepper')
  const minus = el('button', '', '－')
  const plus = el('button', '', '＋')
  const value = el('span', '', Math.round(state.scale * 100) + '%')
  minus.disabled = state.scale <= state.scaleMin + 1e-6
  plus.disabled = state.scale >= state.scaleMax - 1e-6
  minus.addEventListener('click', () => settings.scale(-1))
  plus.addEventListener('click', () => settings.scale(1))
  s.append(minus, value, plus)
  return s
}
function button(label, onClick, cls = '') {
  const b = el('button', 'btn ' + cls, label)
  b.addEventListener('click', onClick)
  return b
}
function note(text) {
  return el('div', 'note', text)
}

// ---- navigation ------------------------------------------------------------------
function render() {
  const p = PAGES[stack[stack.length - 1]]
  title.textContent = p.title
  back.classList.toggle('hidden', stack.length === 1)
  const scroll = page.scrollTop
  page.replaceChildren(...p.render())
  page.scrollTop = scroll
}
function go(to) {
  stack.push(to)
  page.scrollTop = 0
  render()
}
back.addEventListener('click', () => {
  if (stack.length > 1) stack.pop()
  page.scrollTop = 0
  render()
})
document.getElementById('close').addEventListener('click', () => settings.close())
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') settings.close()
})

settings.onState(s => {
  state = s
  render()
})
settings.ready()

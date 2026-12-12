/* global settings */
// A small settings panel laid out like a phone's: a short home page, and the
// details one or two taps further in.
let state = { fx: {}, share: 20, shareMin: 10, shareMax: 25 }
const stack = ['home']
const page = document.getElementById('page')
const title = document.getElementById('title')
const back = document.getElementById('back')

const PAGES = {
  home: {
    title: '设置',
    render: () => [
      group([
        link('显示方式', 'show'),
        link('大小与位置', 'size'),
      ]),
      group([link(state.trying ? '试晃（正在放）' : '试晃', 'try')]),
      group([link('找回与退出', 'about')]),
    ],
  },
  show: {
    title: '显示方式',
    render: () => [
      group([switchRow('在所有软件里都显示', state.stay, () => settings.setStay(!state.stay))]),
      note(
        state.stay
          ? '开着：DA 在任何软件、任何页面都显示，包括 ChatGPT 的聊天和 Work、浏览器等；关掉 Claude Code 和 Codex 后也还在。要它走，点「找回与退出」里的「退出 DA」。'
          : state.canFollow
            ? '关着：只在编程助手在最前面时出现，也就是 Claude Code（Claude 桌面版的 Code 页或终端）和 Codex（ChatGPT 应用的 Codex 页）。切到聊天、Cowork、Work 或别的软件，它就藏起来，但还在后台等你叫它。'
            : '关着：Claude Code 和 Codex 都关掉后它就离开。（这个系统上没法判断哪个窗口在最前面，所以它们开着时 DA 会一直显示。）',
      ),
      note('不管哪种，在 Claude Code 里输入 /DA、在 Codex 里输入 $DA，都能把它叫到鼠标所在的屏幕。'),
    ],
  },
  size: {
    title: '大小与位置',
    render: () => [
      group([row('高度占屏幕', sizeBox())]),
      note(`直接填 ${state.shareMin} 到 ${state.shareMax} 之间的数，按回车生效；也可以按 －／＋ 一点点调。最大是屏幕高度的 30%，换到小屏幕上会自动缩到合适的大小。`),
      button('回到右下角', () => settings.home()),
    ],
  },
  try: {
    title: '试晃',
    render: () => [
      note('不用跑任务也能看。「放一遍」放整组，点某一项只放那个，再点就停。'),
      ...(state.tryGroups || []).flatMap(g => [section(g), group(g.steps.map((label, i) => tryRow(g, i, label)))]),
    ],
  },
  about: {
    title: '找回与退出',
    render: () => [
      note('开 Claude Code 对话时 DA 会自动出来。要不要它在所有软件里都显示，在「显示方式」里设置。'),
      note('找不到它？在 Claude Code 里输入 /DA，它会跳到鼠标所在那块屏幕的右下角。'),
      button('退出 DA', () => settings.quit(), 'danger'),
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
function switchRow(label, on, onClick) {
  const r = row(label, el('div', 'switch' + (on ? ' on' : '')))
  r.classList.add('link')
  r.addEventListener('click', onClick)
  return r
}
// The size: －, the number (type one in), ＋. Shown and taken in % of the screen's height.
function sizeBox() {
  const s = el('div', 'stepper')
  const minus = el('button', '', '－')
  const plus = el('button', '', '＋')
  const box = el('label', 'num')
  const input = document.createElement('input')
  input.type = 'number'
  input.min = state.shareMin
  input.max = state.shareMax
  input.step = 1
  input.value = state.share
  input.addEventListener('change', () => settings.share(input.value))
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') input.blur()
  })
  box.append(input, el('span', '', '%'))
  minus.disabled = state.share <= state.shareMin
  plus.disabled = state.share >= state.shareMax
  minus.addEventListener('click', () => settings.scale(-1))
  plus.addEventListener('click', () => settings.scale(1))
  s.append(minus, box, plus)
  return s
}
function button(label, onClick, cls = '') {
  const b = el('button', 'btn ' + cls, label)
  b.addEventListener('click', onClick)
  return b
}
// 试晃: a group's heading with its play button, and one row per state.
function section(g) {
  const t = state.trying
  const whole = !!t && t.group === g.id && t.only === null
  const s = el('div', 'sect')
  s.appendChild(el('span', 'label', g.title))
  const b = el('button', 'play', whole ? '■ 停止' : '▶ 放一遍')
  b.addEventListener('click', () => settings.tryOut(g.id, null))
  s.appendChild(b)
  return s
}
function tryRow(g, i, label) {
  const t = state.trying
  const on = !!t && t.group === g.id && t.step === i
  const alone = on && t.only === i
  const r = row(label, el('span', 'chev', alone ? '■' : on ? '●' : '▶'))
  r.classList.add('link')
  if (on) r.classList.add('playing')
  r.addEventListener('click', () => settings.tryOut(g.id, i))
  return r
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

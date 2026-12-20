// Watches Claude Code's transcripts (~/.claude/projects/**/*.jsonl), and
// Codex's (~/.codex/sessions/**/rollout-*.jsonl, see onCodexLine), and turns
// what is appended to them into a mode for the buddy:
//   0 IDLE   no conversation running: a gentle sway
//   1 THINK  a turn runs but no tool has been called lately
//   2 MEDIUM 3 FAST 4 FRENZY   tools coming in, the denser the higher
//   5 WAIT   Claude asked the person something and waits for the answer
//   6 PARTY  a turn that did real work just finished: a short celebration
// The shown working level climbs and falls one step at a time, so it never
// jumps from medium to frenzy, and frenzy is held a few seconds once reached.
// Only appended lines are read; history is ignored.
// With several conversations open, the buddy follows one: its owner (see
// setOwner), the one it was called up from. The others' work moves nothing.
// Until the owner's transcript has been seen, every conversation counts.
const fs = require('fs')
const path = require('path')
const os = require('os')
const { EventEmitter } = require('events')
const norm = p => path.resolve(String(p)).replace(/\\/g, '/').toLowerCase()

// Claude Code keeps its data in ~/.claude, or wherever CLAUDE_CONFIG_DIR points.
const ROOT = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects')
const TICK_MS = 200
const HALF_LIFE_MS = 8000 // energy decay
const STUCK_MS = 10 * 60 * 1000 // a turn with no writes this long is over
const ASK_WAIT_MS = 30 * 60 * 1000 // ...unless it waits on the person: as long as main.js keeps a knock
const UP_STEP_MS = 1800 // at most one level up per this long
const DOWN_STEP_MS = 3000 // at most one level down per this long
const FRENZY_HOLD_MS = 5000 // frenzy, once reached, stays at least this long
const LONG_TOOL_MS = 3000 // a shell command running longer counts as working
const PARTY_MS = 2200

const IDLE = 0
const THINK = 1
const FRENZY = 4
const WAIT = 5
const PARTY = 6

// How much one call of a tool adds. Changing things weighs more than reading.
function weight(name = '') {
  if (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(name)) return 1.7
  if (/^(Bash|PowerShell)$/.test(name)) return 1.5
  if (/^(Agent|Task)$/.test(name)) return 1.5
  if (/^(Read|Grep|Glob|LS|WebFetch|WebSearch|ToolSearch)$/.test(name)) return 0.9
  return 1.0
}
const isShell = name => /^(Bash|PowerShell)$/.test(name || '')
const isQuestion = name => /^(AskUserQuestion|ExitPlanMode)$/.test(name || '')
// Codex's tools: shell commands (exec, shell, local_shell), file edits
// (apply_patch), and others.
function codexWeight(name = '') {
  if (/apply_patch/.test(name)) return 1.7
  if (/^(exec|shell|local_shell|exec_command|unified_exec)/.test(name)) return 1.5
  return 1.0
}
const isCodexShell = name => /^(exec|shell|local_shell|exec_command|unified_exec)/.test(name || '')
const CODEX_CALL = /^(function_call|custom_tool_call|local_shell_call)$/
const isCodexQuestion = name => /^request_user_input/.test(name || '')
const CODEX_OUTPUT = /^(function_call_output|custom_tool_call_output|local_shell_call_output)$/
// A Codex call that asks to run outside the sandbox, by its own argument (JSON
// for a function call, JavaScript for the exec orchestrator), not by any
// mention of the word in a command.
const CODEX_ESCALATE = /["']?sandbox_permissions["']?\s*:\s*["']require_escalated["']|["']?with_escalated_permissions["']?\s*:\s*true\b/
// Nobody to click for in this Codex turn: its auto reviewer answers approval
// asks, it never asks, or it runs with no sandbox (nothing to escalate from).
function codexAutoOk(c) {
  return (
    c.approvals_reviewer === 'auto_review' ||
    c.approval_policy === 'never' ||
    (c.sandbox_policy && c.sandbox_policy.type === 'danger-full-access') ||
    (c.permission_profile && c.permission_profile.type === 'disabled')
  )
}
// What a Codex call's output says, as text (a string, or input_text parts).
function codexText(o) {
  if (typeof o === 'string') return o
  if (Array.isArray(o)) return o.map(x => (x && typeof x.text === 'string' ? x.text : '')).join('')
  return ''
}
// Appends to a file another program keeps open raise no change event on
// Windows (the Codex app keeps its rollout open), so recent rollouts are also
// checked for growth this often.
const POLL_MS = 300
// a question card left unanswered this long is taken as gone
const QUESTION_STALE_MS = 30 * 60 * 1000
const POLL_DAYS = 3
// The person calling DA in a Codex chat: $DA, the app's [$da-plugin:DA](...)
// link, or /DA at the start (the same test as codex/hook.ps1).
const DA_CALL = /(^|[\s[(])\$(da-plugin:)?da(\]|\s|$)|^\s*\/da(\s|$)/i
// Instructions and context Codex adds as a "user" message (AGENTS.md, the
// environment), not something the person typed.
// Codex writes rollout-<time>-<id>.jsonl; Claude Code <id>.jsonl
// Which coding agent wrote a conversation log: Codex (rollout-*.jsonl),
// DeepSeek Harness (the log dsh/index.mjs writes under ~/.da-plugin/dsh),
// Antigravity (~/.gemini/antigravity*/brain) or Claude Code (the rest).
const agentOfFile = file => {
  const f = String(file || '').replace(/\\/g, '/')
  if (/^rollout-.*\.jsonl$/.test(path.basename(f))) return 'codex'
  if (/\/\.da-plugin\/dsh\//.test(f)) return 'dsh'
  if (/\/\.gemini\/antigravity[^/]*\/brain\//.test(f)) return 'agy'
  return 'claude'
}
function isCodexContext(p) {
  const parts = Array.isArray(p.content) ? p.content : []
  return parts.length > 0 && parts.every(c => /^\s*(<|# AGENTS\.md)/.test((c && c.text) || ''))
}
function codexCallsDa(p) {
  if (p.role !== 'user' || !Array.isArray(p.content)) return false
  return p.content.some(c => {
    const t = c && typeof c.text === 'string' ? c.text : ''
    // the instructions and context Codex adds as "user" parts are not the person
    return t && !/^\s*(<|# AGENTS\.md)/.test(t) && DA_CALL.test(t)
  })
}
// A call that waits for the person: a question, or a Codex escalation.
const isAsk = p => (p.agy ? p.name === 'ask_question' : p.codex ? isCodexQuestion(p.name) || p.escalate : isQuestion(p.name))
// Antigravity (Google's agent: the app, agy and the IDE) keeps one log per
// conversation, brain/<id>/.system_generated/logs/transcript.jsonl, a line per
// finished step. Its other .jsonl files there (transcript_full, chunks/) repeat
// those steps and are not read.
const isAgyCopy = file => /(^|[\\/])(transcript_full\.jsonl$|chunks[\\/])/.test(file)
function agyWeight(name = '') {
  if (/^(write_file|edit_file|replace|multi_edit)/.test(name)) return 1.7
  if (/^(run_command|invoke_subagent)/.test(name)) return 1.5
  if (/^(read_file|list_dir|search|grep|find|view)/.test(name)) return 0.9
  return 1.0
}
// What the person typed: the text inside <USER_REQUEST>
function agyRequest(content = '') {
  const m = /<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/.exec(String(content))
  return m ? m[1] : ''
}

// Energy thresholds for levels 2..4 (below the first is THINK).
function levelForEnergy(e) {
  if (e < 0.8) return THINK
  if (e < 2.6) return 2
  if (e < 5.0) return 3
  return FRENZY
}

class Activity extends EventEmitter {
  constructor({ root = ROOT, now = () => Date.now() } = {}) {
    super()
    this.roots = new Map() // transcripts folder -> { watcher, retry }
    this.root = root
    this.now = now
    this.offsets = new Map()
    this.primed = new Set() // files that were there when DA started, read from their end
    this.partial = new Map()
    this.sessions = new Map() // file -> session
    // Codex question cards still on screen: file -> Map(call id -> when asked).
    // The card is "async": the call returns at once, the card stays until the
    // person answers (a <send_user_message_question_reply> message), even
    // after the turn ends.
    this.questions = new Map()
    this.energy = 0
    this.shown = IDLE // working level on screen (1..4), or IDLE
    this.lastStep = 0
    this.frenzySince = 0
    this.partyUntil = 0
    this.mode = -1
    this.owner = null // { id, path } of the conversation followed, or null: all
    this.ownerSeen = false
    this.follow = 'one'
  }

  // Follow one conversation: key is its transcript's path, or its session id
  // (Codex rollouts are named rollout-<time>-<id>.jsonl). null: follow all.
  setOwner(key) {
    if (!key) {
      this.owner = null
      this.ownerSeen = false
      return
    }
    const p = norm(key)
    if (this.owner && this.owner.path === p) return
    this.owner = { id: path.basename(p).replace(/\.jsonl$/, ''), path: p }
    this.ownerSeen = [...this.sessions.keys()].some(f => this.isOwner(f))
  }

  // Is this file the owner's? Its transcript, its subagents' (<id>/subagents/),
  // or a rollout whose name carries its id.
  isOwner(file) {
    if (!this.owner) return true
    const f = norm(file)
    const { id } = this.owner
    return f === this.owner.path || f.includes('/' + id + '/') || (id.length >= 8 && path.basename(f).includes(id))
  }
  // DA answers only to the coding agent it was called from ('claude',
  // 'codex', 'dsh' or 'agy'): another agent's work, questions and Allow prompts are not its.
  setAgent(agent) {
    this.agent = agent || null
  }
  // How wide DA looks (the 跟随范围 setting): 'one' the conversation it was
  // called from (the default), 'agent' every conversation of that agent,
  // 'all' every conversation of every agent, added together.
  setFollow(mode) {
    this.follow = mode === 'agent' || mode === 'all' ? mode : 'one'
  }
  counts(file) {
    if (this.follow === 'all') return true
    if (this.follow !== 'agent' && this.owner && this.ownerSeen) return this.isOwner(file)
    return !this.agent || agentOfFile(file) === this.agent
  }

  // Called up with no conversation named (Codex's /DA skill): the one that
  // wrote last, within the last few seconds, is the one that asked.
  // agent: only that agent's conversations (a call from Codex never claims a
  // busy Claude Code one).
  claimRecent(within = 15000, agent = null) {
    let best = null
    for (const [file, s] of this.sessions) {
      if (agent && agentOfFile(file) !== agent) continue
      if (this.now() - s.last <= within && (!best || s.last > best.last)) best = { file, last: s.last }
    }
    if (best) this.setOwner(best.file)
    return best ? best.file : null
  }

  session(file) {
    let s = this.sessions.get(file)
    if (!s && this.owner && !this.ownerSeen && this.isOwner(file)) this.ownerSeen = true
    if (!s) {
      // cells: Codex scripts that asked to leave the sandbox and went on in the
      // background (cell id -> when they asked), until one says it finished
      s = { busy: false, last: 0, pending: new Map(), cells: new Map(), tools: 0, isSub: /[\\/]subagents[\\/]/.test(file) }
      this.sessions.set(file, s)
    }
    return s
  }

  start() {
    this.addRoot(this.root)
    this.timer = setInterval(() => this.tick(), TICK_MS)
    this.poller = setInterval(() => this.pollCodex(), POLL_MS)
    this.tick()
  }

  // Also follow another transcripts folder (a session run with its own
  // CLAUDE_CONFIG_DIR). Adding one already followed does nothing.
  addRoot(root) {
    root = path.resolve(root)
    if (this.stopped || this.roots.has(root)) return
    const w = { watcher: null, retry: null }
    this.roots.set(root, w)
    this.primeOffsets(root)
    this.watch(root, w)
  }

  // A fresh install may have no transcripts folder yet, and a watcher can die
  // (folder deleted, network drive): keep trying until one holds.
  watch(root, w) {
    if (this.stopped) return
    const again = () => {
      w.watcher?.close()
      w.watcher = null
      w.retry = setTimeout(() => this.watch(root, w), 5000)
    }
    try {
      w.watcher = fs.watch(root, { recursive: true }, (_, name) => {
        if (name && String(name).endsWith('.jsonl') && !isAgyCopy(String(name))) this.readNew(path.join(root, String(name)))
      })
      w.watcher.on('error', again)
    } catch {
      again()
    }
  }

  stop() {
    this.stopped = true
    for (const w of this.roots.values()) {
      clearTimeout(w.retry)
      w.watcher?.close()
    }
    clearInterval(this.timer)
    clearInterval(this.poller)
  }

  primeOffsets(dir) {
    let entries = []
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) this.primeOffsets(p)
      else if (e.name.endsWith('.jsonl')) {
        try {
          this.offsets.set(p, fs.statSync(p).size)
          this.primed.add(p)
        } catch {}
      }
    }
  }

  readNew(file) {
    let size
    try {
      size = fs.statSync(file).size
    } catch {
      return
    }
    const from = this.offsets.get(file) ?? 0 // a new file is read from its start
    if (size < from) this.offsets.set(file, 0) // truncated or replaced
    if (size <= (this.offsets.get(file) ?? 0)) return
    const start = this.offsets.get(file) ?? 0
    if (this.primed.delete(file) && start > 0 && /^rollout-/.test(path.basename(file))) this.seedCodexContext(file, start)
    let text = ''
    try {
      const fd = fs.openSync(file, 'r')
      const buf = Buffer.alloc(Math.min(size - start, 8 * 1024 * 1024))
      const n = fs.readSync(fd, buf, 0, buf.length, start)
      fs.closeSync(fd)
      text = buf.subarray(0, n).toString('utf8')
      this.offsets.set(file, start + n)
    } catch {
      return
    }
    const lines = ((this.partial.get(file) ?? '') + text).split('\n')
    this.partial.set(file, lines.pop() ?? '')
    // A $DA call counts only when it came alone: Codex importing a whole old
    // conversation (it imports Claude Code's) writes many messages at once.
    this.batch = { users: 0, calls: 0 }
    for (const line of lines) this.onLine(file, line)
    const b = this.batch
    this.batch = null
    if (b.calls && b.users === 1) this.emit('summon', file)
  }

  // Recent Codex rollouts that grew since last read (see POLL_MS).
  pollCodex() {
    const since = this.now() - POLL_DAYS * 24 * 60 * 60 * 1000
    for (const file of [...this.offsets.keys()]) {
      const m = /^rollout-(\d{4})-(\d{2})-(\d{2})T/.exec(path.basename(file))
      if (m && Date.UTC(+m[1], +m[2] - 1, +m[3] + 1) >= since) this.readNew(file)
    }
  }

  // A Codex conversation already going when DA started: the turn_context that
  // set its approval mode lies before the part DA reads. Take the latest one.
  seedCodexContext(file, upto) {
    try {
      const n = Math.min(upto, 2 * 1024 * 1024)
      const buf = Buffer.alloc(n)
      const fd = fs.openSync(file, 'r')
      const got = fs.readSync(fd, buf, 0, n, upto - n)
      fs.closeSync(fd)
      const lines = buf.subarray(0, got).toString('utf8').split('\n')
      for (let i = lines.length - 1; i >= 0; i--) {
        if (!lines[i].includes('"turn_context"')) continue
        try {
          const d = JSON.parse(lines[i])
          if (d && d.type === 'turn_context' && d.payload) {
            this.session(file).autoOk = codexAutoOk(d.payload)
            return
          }
        } catch {}
      }
    } catch {}
  }

  onLine(file, line) {
    if (!line.trim()) return
    let d
    try {
      d = JSON.parse(line)
    } catch {
      return
    }
    if (d && typeof d.step_index === 'number' && typeof d.type === 'string' && d.source) return this.onAgyLine(file, d)
    if (d && d.type === 'turn_context' && d.payload) {
      // Who answers Codex's approval asks this turn: the person, or nobody.
      this.session(file).autoOk = codexAutoOk(d.payload)
      return
    }
    if (d && (d.type === 'event_msg' || d.type === 'response_item') && d.payload) return this.onCodexLine(file, d.payload, d.type)
    const m = d && d.message
    if (!m || (d.type !== 'user' && d.type !== 'assistant')) return
    const s = this.session(file)
    const t = this.now()
    const mine = this.counts(file)
    if (mine) this.emit('activity')
    const content = Array.isArray(m.content) ? m.content : []

    if (d.type === 'user') {
      // Esc / stop: "[Request interrupted by user]" ends the turn, with no end_turn.
      if (content.some(c => c && c.type === 'text' && /^\[Request interrupted by user/.test(c.text || ''))) {
        s.busy = false
        s.pending.clear()
        s.cells.clear()
        s.tools = 0
        s.last = t
        return
      }
      const results = content.filter(c => c && c.type === 'tool_result')
      for (const r of results) s.pending.delete(r.tool_use_id)
      if (typeof m.content === 'string' && !d.isMeta) {
        // A new prompt: a turn starts.
        if (!s.busy) s.tools = 0
        if (mine) this.energy = Math.max(this.energy, 1.0)
      }
      s.busy = true
      s.last = t
    } else {
      s.busy = true
      s.last = t
      const uses = content.filter(c => c && c.type === 'tool_use')
      for (const u of uses) {
        s.pending.set(u.id, { name: u.name, at: t })
        s.tools += 1
        if (!isQuestion(u.name) && mine) this.energy = Math.min(10, this.energy + weight(u.name))
      }
      if (!uses.length && mine) this.energy = Math.min(10, this.energy + 0.12) // writing / thinking
      if (m.stop_reason === 'end_turn' || m.stop_reason === 'stop_sequence') {
        s.busy = false
        s.pending.clear()
        s.cells.clear()
        if (!s.isSub && s.tools > 0 && mine) this.partyUntil = t + PARTY_MS
        s.tools = 0
      }
    }
  }

  // A Codex rollout line: event_msg (task_started, task_complete,
  // turn_aborted, user_message...) or response_item (a tool call, its
  // output, reasoning, a message).
  onCodexLine(file, p, kind) {
    const s = this.session(file)
    const t = this.now()
    const type = p.type
    const mine = this.counts(file)
    if (kind === 'event_msg') {
      if (type === 'task_started') {
        if (!s.busy) s.tools = 0
        s.busy = true
        s.last = t
        if (mine) this.energy = Math.max(this.energy, 1.0)
        if (mine) this.emit('activity')
      } else if (type === 'task_complete' || type === 'turn_aborted') {
        s.busy = false
        s.pending.clear()
        s.cells.clear()
        if (type === 'task_complete' && s.tools > 0 && mine) this.partyUntil = t + PARTY_MS
        s.tools = 0
        s.last = t
        if (mine) this.emit('activity')
      }
      return
    }
    if (type === 'message' && p.role === 'user' && this.questions.has(file)) {
      const q = this.questions.get(file)
      const text = (Array.isArray(p.content) ? p.content : []).map(c => (c && c.text) || '').join(' ')
      if (/<send_user_message_question_reply>/.test(text)) {
        const answered = [...q.keys()].filter(id => text.includes(id))
        if (answered.length) for (const id of answered) q.delete(id)
        else q.clear()
      } else if (!isCodexContext(p)) q.clear() // typed something instead
      if (!q.size) this.questions.delete(file)
    }
    // $DA or /DA typed in a Codex chat: show up now, without waiting for the
    // model to run the start script (it is written as the turn starts).
    if (type === 'message' && p.role === 'user' && !isCodexContext(p)) {
      const call = codexCallsDa(p)
      if (this.batch) {
        this.batch.users += 1
        if (call) this.batch.calls += 1
      } else if (call) this.emit('summon', file)
    }
    // A tool call means a turn is running, even if its task_started went by
    // before this buddy was watching (called up with /DA mid-turn). Other
    // lines outside a turn are left alone.
    if (!s.busy) {
      if (!CODEX_CALL.test(type)) return
      s.busy = true
      s.tools = 0
    }
    s.last = t
    if (mine) this.emit('activity')
    if (CODEX_CALL.test(type)) {
      const name = p.name || (type === 'local_shell_call' ? 'local_shell' : '')
      // a command that asks to run outside the sandbox waits for the person's Allow
      // or a question (Plan mode) asked from inside a script: also waits on a click
      const escalate =
        (!s.autoOk && CODEX_ESCALATE.test(String(p.input || '') + String(p.arguments || ''))) ||
        /\btools\.request_user_input\s*\(/.test(String(p.input || ''))
      // waiting on a script that went on in the background: which one
      let cell
      if (name === 'wait') {
        try {
          cell = JSON.parse(p.arguments || '{}').cell_id
        } catch {}
      }
      s.pending.set(p.call_id || p.id || String(t), { name, at: t, codex: true, escalate, cell })
      s.tools += 1
      if (!isCodexQuestion(name) && mine) this.energy = Math.min(10, this.energy + codexWeight(name))
    } else if (CODEX_OUTPUT.test(type)) {
      const was = s.pending.get(p.call_id)
      s.pending.delete(p.call_id)
      const text = codexText(p.output)
      if (was && /^request_user_input_async/.test(was.name) && /"accepted"\s*:\s*true/.test(text)) {
        if (!this.questions.has(file)) this.questions.set(file, new Map())
        this.questions.get(file).set(p.call_id, was.at)
      }
      if (was && was.escalate) {
        // "Script running with cell ID g14:8": it went on in the background, the
        // Allow it asked for may still be on screen. Keep waiting on that cell.
        const m = /^Script running with cell ID (\S+)/.exec(text)
        if (m) s.cells.set(m[1], was.at)
      } else if (was && was.cell && !/^Script running/.test(text)) s.cells.delete(was.cell)
    } else if (mine && (type === 'reasoning' || (type === 'message' && p.role === 'assistant'))) {
      this.energy = Math.min(10, this.energy + 0.12)
    }
  }

  // An Antigravity step: USER_INPUT (a prompt), PLANNER_RESPONSE (the model's
  // reply; with tool_calls it goes on, without them the turn is over), GENERIC
  // (one call's result, in the order asked; RUNNING: it went on in the
  // background), ERROR_MESSAGE (a retry).
  onAgyLine(file, d) {
    const s = this.session(file)
    const t = this.now()
    const mine = this.counts(file)
    if (d.type === 'USER_INPUT') {
      if (d.source !== 'USER_EXPLICIT') return
      // /da or $DA on its own: show up now, without waiting for the model
      const text = agyRequest(d.content).trim()
      const call = text.length <= 16 && DA_CALL.test(text)
      if (this.batch) {
        this.batch.users += 1
        if (call) this.batch.calls += 1
      } else if (call) this.emit('summon', file)
      if (!s.busy) s.tools = 0
      s.busy = true
      s.pending.clear()
      s.last = t
      if (mine) {
        this.energy = Math.max(this.energy, 1.0)
        this.emit('activity')
      }
      return
    }
    if (d.type === 'PLANNER_RESPONSE') {
      const calls = Array.isArray(d.tool_calls) ? d.tool_calls : []
      s.busy = true
      s.last = t
      if (mine) this.emit('activity')
      calls.forEach((c, i) => {
        const name = (c && c.name) || ''
        s.pending.set(`${d.step_index}:${i}`, { name, at: t, agy: true })
        s.tools += 1
        if (name !== 'ask_question' && mine) this.energy = Math.min(10, this.energy + agyWeight(name))
      })
      if (!calls.length) {
        // no call: the model has answered and the turn is over
        s.busy = false
        s.pending.clear()
        if (!s.isSub && s.tools > 0 && mine) this.partyUntil = t + PARTY_MS
        s.tools = 0
      } else if (mine && d.thinking) this.energy = Math.min(10, this.energy + 0.12)
      return
    }
    if (d.type === 'GENERIC' && s.busy) {
      const first = s.pending.keys().next()
      if (!first.done) s.pending.delete(first.value)
      s.last = t
      if (mine) this.emit('activity')
    }
  }

  tick() {
    const t = this.now()
    this.energy *= Math.pow(0.5, TICK_MS / HALF_LIFE_MS)
    if (this.energy < 0.01) this.energy = 0

    let busy = false
    let waiting = false
    let waitFrom = 0 // when the oldest open "needs your click" began
    let longShell = false
    for (const [file, s] of this.sessions) {
      // (a question or an Allow writes nothing while it waits: not stuck)
      if (s.busy && t - s.last > ([...s.pending.values()].some(isAsk) || s.cells.size ? ASK_WAIT_MS : STUCK_MS)) {
        s.busy = false
        s.pending.clear()
        s.cells.clear()
      }
      if (!s.busy) {
        // Forget sessions quiet for an hour, so a buddy left running for days stays small.
        if (t - s.last > 60 * 60 * 1000) {
          this.sessions.delete(file)
          this.partial.delete(file)
        }
        continue
      }
      if (!this.counts(file)) continue // another conversation: not the one followed
      const pend = [...s.pending.values()]
      const asks = pend.filter(isAsk).map(p => p.at).concat([...s.cells.values()])
      if (asks.length) {
        waiting = true
        const from = Math.min(...asks)
        waitFrom = waitFrom ? Math.min(waitFrom, from) : from
      } else busy = true
      if (pend.some(p => (p.agy ? p.name === 'run_command' : p.codex ? isCodexShell(p.name) : isShell(p.name)) && t - p.at > LONG_TOOL_MS)) longShell = true
    }

    // Codex question cards still waiting, whether or not a turn runs.
    for (const [file, q] of this.questions) {
      for (const [id, at] of q) if (t - at > QUESTION_STALE_MS) q.delete(id)
      if (!q.size) {
        this.questions.delete(file)
        continue
      }
      if (!this.counts(file)) continue
      waiting = true
      const from = Math.min(...q.values())
      waitFrom = waitFrom ? Math.min(waitFrom, from) : from
    }

    // Working level, one step at a time.
    if (busy) {
      let target = levelForEnergy(this.energy)
      if (longShell && target < 2) target = 2 // a long command is work, not musing
      let cur = this.shown < THINK ? THINK : this.shown
      if (this.shown < THINK) this.lastStep = t
      if (target > cur && t - this.lastStep >= UP_STEP_MS) {
        cur += 1
        this.lastStep = t
      } else if (target < cur && t - this.lastStep >= DOWN_STEP_MS) {
        if (!(cur === FRENZY && t - this.frenzySince < FRENZY_HOLD_MS)) {
          cur -= 1
          this.lastStep = t
        }
      }
      if (cur === FRENZY && this.shown !== FRENZY) this.frenzySince = t
      this.shown = cur
    } else {
      this.shown = IDLE
      this.energy = Math.min(this.energy, 1)
    }

    // main.js turns this into knock / bounce / sleep, like any other ask
    this.waitingSince = waiting ? waitFrom : 0

    let mode
    if (busy) mode = this.shown
    else if (waiting) mode = WAIT
    else if (t < this.partyUntil) mode = PARTY
    else mode = IDLE
    if (busy) this.partyUntil = 0

    if (mode !== this.mode) {
      this.mode = mode
      this.emit('level', mode)
    }
  }
}

module.exports = { Activity, IDLE, THINK, FRENZY, WAIT, PARTY, agentOfFile }

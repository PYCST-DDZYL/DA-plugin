// node test/activity.test.js — drives activity.js on a fake clock.
const assert = require('assert')
const path = require('path')
const { Activity } = require(path.join(__dirname, '..', 'activity.js'))

function harness() {
  let t = 1_000_000
  const a = new Activity({ now: () => t })
  const modes = []
  a.on('level', m => modes.push({ t, m }))
  const run = ms => {
    for (let i = 0; i < ms / 200; i++) {
      t += 200
      a.tick()
    }
  }
  let id = 0
  const F = 'C:/x/projects/p/s.jsonl'
  const line = (o, file = F) => a.onLine(file, JSON.stringify(o))
  const prompt = (file) => line({ type: 'user', message: { role: 'user', content: 'do it' } }, file)
  const tool = (name, file) => {
    const tid = 't' + ++id
    line({ type: 'assistant', message: { role: 'assistant', stop_reason: 'tool_use', content: [{ type: 'tool_use', id: tid, name }] } }, file)
    return tid
  }
  const result = (tid, file) => line({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: tid }] } }, file)
  const call = (name, file) => result(tool(name, file), file)
  const end = file => line({ type: 'assistant', message: { role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'text' }] } }, file)
  return { a, run, modes, prompt, tool, result, call, end, now: () => t, mode: () => a.mode }
}

const steps = modes => {
  for (let i = 1; i < modes.length; i++) {
    const p = modes[i - 1].m
    const c = modes[i].m
    if (p >= 1 && p <= 4 && c >= 1 && c <= 4) assert(Math.abs(c - p) === 1, `jumped ${p}->${c}`)
  }
}

let n = 0
const queue = []
function test(name, fn) {
  queue.push([name, fn])
}

test('idle when nothing runs', () => {
  const h = harness()
  h.run(3000)
  assert.strictEqual(h.mode(), 0)
})

test('a prompt starts in thinking, then climbs with reads, never jumping', () => {
  const h = harness()
  h.prompt()
  h.run(400)
  assert.strictEqual(h.mode(), 1)
  for (let i = 0; i < 6; i++) {
    h.call('Read')
    h.run(3000)
  }
  assert(h.mode() >= 2 && h.mode() <= 3, 'reads reach medium/fast, got ' + h.mode())
  steps(h.modes)
})

test('steady editing reaches frenzy step by step and holds it', () => {
  const h = harness()
  h.prompt()
  const seen = []
  for (let i = 0; i < 14; i++) {
    h.call(i % 2 ? 'Edit' : 'Bash')
    h.run(3000)
    seen.push(h.mode())
  }
  assert(seen.includes(4), 'reached frenzy: ' + seen.join(','))
  steps(h.modes)
  // Frenzy lasts more than a moment.
  const f = h.modes.findIndex(x => x.m === 4)
  const after = h.modes[f + 1]
  assert(!after || after.t - h.modes[f].t >= 5000, 'frenzy held >= 5 s')
  // Then calm down gradually when work stops (thinking).
  h.run(40000)
  assert.strictEqual(h.mode(), 1)
  steps(h.modes)
})

test('a long shell command keeps it at least at medium', () => {
  const h = harness()
  h.prompt()
  h.run(20000)
  assert.strictEqual(h.mode(), 1)
  h.tool('Bash') // runs, no result yet
  h.run(15000)
  assert(h.mode() >= 2, 'long command counts as work, got ' + h.mode())
})

test('waiting on the person, then back to work', () => {
  const h = harness()
  h.prompt()
  h.call('Edit')
  h.run(2000)
  const q = h.tool('AskUserQuestion')
  h.run(1000)
  assert.strictEqual(h.mode(), 5)
  h.run(60000)
  assert.strictEqual(h.mode(), 5, 'still waiting after a minute')
  h.result(q)
  h.run(400)
  assert(h.mode() >= 1 && h.mode() <= 4)
})

test('a finished turn with work celebrates, then idles', () => {
  const h = harness()
  h.prompt()
  h.call('Edit')
  h.run(2000)
  h.end()
  h.run(400)
  assert.strictEqual(h.mode(), 6)
  h.run(3000)
  assert.strictEqual(h.mode(), 0)
})

test('a plain chat answer does not celebrate', () => {
  const h = harness()
  h.prompt()
  h.run(1000)
  h.end()
  h.run(400)
  assert.strictEqual(h.mode(), 0)
})

test('a subagent finishing does not celebrate or stop the main turn', () => {
  const h = harness()
  const SUB = 'C:/x/projects/p/s/subagents/agent-1.jsonl'
  h.prompt()
  h.call('Agent')
  h.prompt(SUB)
  h.call('Read', SUB)
  h.end(SUB)
  h.run(400)
  assert(h.mode() >= 1 && h.mode() <= 4, 'main turn still working, got ' + h.mode())
})

test('a turn that never ends is dropped after 10 minutes', () => {
  const h = harness()
  h.prompt()
  h.run(11 * 60 * 1000)
  assert.strictEqual(h.mode(), 0)
})

test('pressing Esc (interrupt) stops at once, without a party', () => {
  const h = harness()
  h.prompt()
  for (let i = 0; i < 4; i++) h.call('Edit')
  h.tool('Bash')
  h.run(2000)
  assert(h.mode() >= 1)
  h.a.onLine('C:/x/projects/p/s.jsonl', JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user for tool use]' }] } }))
  h.run(400)
  assert.strictEqual(h.mode(), 0)
})

test('no transcripts folder yet: starts fine and keeps retrying', () => {
  const fs = require('fs')
  const os = require('os')
  const root = path.join(os.tmpdir(), 'da-missing-' + process.pid)
  fs.rmSync(root, { recursive: true, force: true })
  const a = new Activity({ root })
  a.start()
  const w = a.roots.get(path.resolve(root))
  assert.strictEqual(w.watcher, null)
  assert(w.retry, 'a retry is scheduled')
  a.stop()
})

test('a second transcripts folder (CLAUDE_CONFIG_DIR) is followed too', async () => {
  const fs = require('fs')
  const os = require('os')
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'da-roots-'))
  const one = path.join(base, 'one')
  const two = path.join(base, 'two', 'p')
  fs.mkdirSync(one, { recursive: true })
  fs.mkdirSync(two, { recursive: true })
  const a = new Activity({ root: one })
  a.start()
  a.addRoot(path.join(base, 'two'))
  a.addRoot(path.join(base, 'two')) // twice: still one watcher
  assert.strictEqual(a.roots.size, 2)
  const seen = []
  const orig = a.readNew.bind(a)
  a.readNew = f => (seen.push(f), orig(f))
  fs.writeFileSync(path.join(two, 's.jsonl'), '{}\n')
  for (let i = 0; i < 40 && !seen.length; i++) await new Promise(r => setTimeout(r, 50))
  a.stop()
  fs.rmSync(base, { recursive: true, force: true })
  assert(seen.some(f => f.endsWith('s.jsonl')), 'a write in the second folder is read')
})

test('long-quiet sessions are forgotten', () => {
  const h = harness()
  h.prompt()
  h.end()
  h.run(61 * 60 * 1000)
  assert.strictEqual(h.a.sessions.size, 0)
})

// Codex: rollout lines (event_msg / response_item).
function codex() {
  const h = harness()
  const F = 'C:/x/.codex/sessions/2026/12/10/rollout-1.jsonl'
  const line = o => h.a.onLine(F, JSON.stringify(o))
  let id = 0
  return {
    ...h,
    start: () => line({ type: 'event_msg', payload: { type: 'task_started', turn_id: 'u' } }),
    call: (name = 'exec') => {
      const c = 'c' + ++id
      line({ type: 'response_item', payload: { type: 'custom_tool_call', call_id: c, name, input: '' } })
      return c
    },
    out: c => line({ type: 'response_item', payload: { type: 'custom_tool_call_output', call_id: c, output: '' } }),
    done: () => line({ type: 'event_msg', payload: { type: 'task_complete', turn_id: 'u' } }),
    abort: () => line({ type: 'event_msg', payload: { type: 'turn_aborted', turn_id: 'u' } }),
  }
}

test('codex: a turn thinks, climbs with tool calls, celebrates, then idles', () => {
  const h = codex()
  h.start()
  h.run(400)
  assert.strictEqual(h.mode(), 1)
  for (let i = 0; i < 8; i++) {
    h.out(h.call(i % 2 ? 'apply_patch' : 'exec'))
    h.run(1000)
  }
  h.run(6000)
  assert(h.mode() >= 2, 'climbed to ' + h.mode())
  steps(h.modes)
  h.done()
  h.run(400)
  assert.strictEqual(h.mode(), 6)
  h.run(3000)
  assert.strictEqual(h.mode(), 0)
})

test('codex: a long shell command counts as work; an aborted turn just stops', () => {
  const h = codex()
  h.start()
  h.call('exec')
  h.run(8000)
  assert(h.mode() >= 2)
  h.abort()
  h.run(400)
  assert.strictEqual(h.mode(), 0)
})

test('codex: joined mid-turn (no task_started seen), tool calls still count', () => {
  const h = codex()
  for (let i = 0; i < 4; i++) {
    h.out(h.call('exec'))
    h.run(1000)
  }
  assert(h.mode() >= 1)
  h.done()
  h.run(400)
  assert.strictEqual(h.mode(), 6)
})

test('codex: asking the person a question waits, like Claude Code', () => {
  const h = codex()
  h.start()
  const q = h.call('request_user_input_async')
  h.run(1000)
  assert.strictEqual(h.mode(), 5)
  h.out(q)
  h.run(400)
  assert.strictEqual(h.mode(), 1)
})

test('codex: a message outside a turn changes nothing', () => {
  const h = codex()
  h.a.onLine('C:/x/.codex/sessions/r.jsonl', JSON.stringify({ type: 'response_item', payload: { type: 'message', role: 'assistant' } }))
  h.run(1000)
  assert.strictEqual(h.mode(), 0)
})

;(async () => {
  for (const [name, fn] of queue) {
    await fn()
    n++
    console.log('ok', name)
  }
  console.log(`${n} passed`)
})().catch(e => {
  console.error(e)
  process.exit(1)
})

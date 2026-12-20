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

// Several conversations: the buddy follows its owner only.
test('owner: another conversation working moves nothing; the owner does', () => {
  const h = harness()
  const A = 'C:/x/projects/p/aaaaaaaa-1111.jsonl'
  const B = 'C:/x/projects/p/bbbbbbbb-2222.jsonl'
  h.prompt(A) // the owner has been seen
  h.end(A)
  h.run(3000)
  h.a.setOwner(A)
  h.prompt(B)
  for (let i = 0; i < 6; i++) {
    h.call('Bash', B)
    h.run(1000)
  }
  assert.strictEqual(h.mode(), 0, 'B is not followed')
  h.end(B)
  h.run(400)
  assert.strictEqual(h.mode(), 0, 'no party for B')
  h.prompt(A)
  h.call('Edit', A)
  h.run(1000)
  assert(h.mode() >= 1, 'A is followed')
})

test('跟随范围: by default only the owner counts; "agent" adds its other conversations; "all" adds every agent', () => {
  const h = harness()
  const A = 'C:/x/projects/p/aaaaaaaa-1111.jsonl'
  const B = 'C:/x/projects/p/bbbbbbbb-2222.jsonl'
  const codex = 'C:/c/sessions/2026/01/01/rollout-2026-01-01T00-00-00-abc.jsonl'
  h.prompt(A)
  h.end(A)
  h.run(3000)
  h.a.setOwner(A)
  h.a.setAgent('claude')
  assert.strictEqual(h.a.follow, 'one', 'off by default')
  assert.ok(h.a.counts(A) && !h.a.counts(B) && !h.a.counts(codex))
  h.prompt(B)
  h.call('Bash', B)
  h.run(1000)
  assert.strictEqual(h.mode(), 0, 'default: B moves nothing')
  h.a.setFollow('agent')
  assert.ok(h.a.counts(A) && h.a.counts(B) && !h.a.counts(codex))
  h.call('Bash', B)
  h.run(1000)
  assert(h.mode() >= 1, '"agent": B moves it')
  h.a.setFollow('all')
  assert.ok(h.a.counts(A) && h.a.counts(B) && h.a.counts(codex))
  h.a.setFollow('nonsense')
  assert.strictEqual(h.a.follow, 'one', 'anything else is the default')
  assert.ok(!h.a.counts(B))
})

test('owner: its subagents count; until it is seen, everyone counts', () => {
  const h = harness()
  const A = 'C:/x/projects/p/aaaaaaaa-1111.jsonl'
  const B = 'C:/x/projects/p/bbbbbbbb-2222.jsonl'
  h.a.setOwner(A) // not seen yet
  h.prompt(B)
  h.run(400)
  assert.strictEqual(h.mode(), 1, 'owner unseen: B counts')
  h.end(B)
  h.run(3000)
  h.prompt('C:/x/projects/p/aaaaaaaa-1111/subagents/agent-1.jsonl')
  h.run(400)
  assert.strictEqual(h.mode(), 1, 'the owner subagent counts')
  h.prompt(B)
  h.call('Bash', B)
  h.run(3000)
  assert(h.a.ownerSeen)
})

test('owner: called up with no name, the conversation that wrote last is claimed', () => {
  const h = harness()
  const A = 'C:/x/projects/p/aaaaaaaa-1111.jsonl'
  const B = 'C:/x/projects/p/bbbbbbbb-2222.jsonl'
  h.prompt(A)
  h.run(20000)
  h.prompt(B)
  h.run(1000)
  assert.strictEqual(h.a.claimRecent(), B)
  h.a.setOwner(null)
  h.run(20000)
  assert.strictEqual(h.a.claimRecent(), null, 'nobody wrote lately')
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

test('Codex: no knock with no sandbox, or for a mere mention of the word in a command', () => {
  const run = (ctx, input) => {
    const h = harness()
    const F = 'C:/x/sessions/rollout-2.jsonl'
    const L = o => h.a.onLine(F, JSON.stringify(o))
    L({ type: 'turn_context', payload: ctx })
    L({ type: 'event_msg', payload: { type: 'task_started' } })
    L({ type: 'response_item', payload: { type: 'custom_tool_call', name: 'exec', call_id: 'c1', input } })
    h.run(3000)
    return h.a.waitingSince
  }
  const esc = 'tools.exec_command({cmd:"npm i", sandbox_permissions:"require_escalated"})'
  assert.strictEqual(run({ approval_policy: 'on-request', approvals_reviewer: 'user', sandbox_policy: { type: 'danger-full-access' } }, esc), 0)
  assert.strictEqual(run({ approval_policy: 'on-request', approvals_reviewer: 'user', permission_profile: { type: 'disabled' } }, esc), 0)
  assert.strictEqual(run({ approval_policy: 'never', approvals_reviewer: 'user' }, esc), 0)
  assert.strictEqual(run({ approval_policy: 'on-request', approvals_reviewer: 'user' }, 'tools.exec_command({cmd:"grep require_escalated notes.txt"})'), 0)
  assert.notStrictEqual(run({ approval_policy: 'on-request', approvals_reviewer: 'user' }, esc), 0)
})

test('Codex: a conversation already going when DA starts keeps its approval mode', () => {
  const fs = require('fs')
  const os = require('os')
  for (const reviewer of ['auto_review', 'user']) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'da-act-'))
    const F = path.join(dir, 'rollout-2026-01-01T00-00-00-abc.jsonl')
    const w = o => fs.appendFileSync(F, JSON.stringify(o) + '\n')
    w({ type: 'session_meta', payload: {} })
    w({ type: 'turn_context', payload: { approval_policy: 'on-request', approvals_reviewer: reviewer } })
    w({ type: 'event_msg', payload: { type: 'task_started' } })
    let t = 5_000_000
    const a = new Activity({ root: dir, now: () => t })
    a.primeOffsets(dir) // DA starts: what is already written is skipped
    w({ type: 'response_item', payload: { type: 'custom_tool_call', name: 'exec', call_id: 'c9', input: 'tools.exec_command({cmd:"x", sandbox_permissions:"require_escalated"})' } })
    a.readNew(F)
    for (let i = 0; i < 15; i++) {
      t += 200
      a.tick()
    }
    assert.strictEqual(a.waitingSince > 0, reviewer === 'user', reviewer)
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('a wait on the person is not dropped as a stuck turn after 10 minutes', () => {
  const h = harness()
  h.prompt()
  h.tool('AskUserQuestion')
  const asked = h.now()
  h.run(15 * 60 * 1000)
  assert.strictEqual(h.a.waitingSince, asked)
  h.run(16 * 60 * 1000) // past half an hour: given up, as main.js gives up a knock
  assert.strictEqual(h.a.waitingSince, 0)
})

test('Codex: an escalated script that goes on in the background waits until its cell finishes', () => {
  const h = harness()
  const F = 'C:/x/sessions/rollout-3.jsonl'
  const L = o => h.a.onLine(F, JSON.stringify(o))
  L({ type: 'turn_context', payload: { approval_policy: 'on-request', approvals_reviewer: 'user' } })
  L({ type: 'event_msg', payload: { type: 'task_started' } })
  L({ type: 'response_item', payload: { type: 'custom_tool_call', name: 'exec', call_id: 'e1', input: '// @exec: {"yield_time_ms": 500}\nawait tools.exec_command({cmd:"x",sandbox_permissions:"require_escalated"})' } })
  const at = h.now()
  h.run(600)
  L({ type: 'response_item', payload: { type: 'custom_tool_call_output', call_id: 'e1', output: 'Script running with cell ID g14:8\nWall time 0.5 seconds\nOutput:\n' } })
  h.run(2000)
  assert.strictEqual(h.a.waitingSince, at)
  L({ type: 'response_item', payload: { type: 'function_call', name: 'wait', call_id: 'w1', arguments: '{"cell_id":"g14:8","yield_time_ms":10000}' } })
  L({ type: 'response_item', payload: { type: 'function_call_output', call_id: 'w1', output: [{ type: 'input_text', text: 'Script running with cell ID g14:8\nWall time 10 seconds\n' }] } })
  h.run(2000)
  assert.strictEqual(h.a.waitingSince, at)
  L({ type: 'response_item', payload: { type: 'function_call', name: 'wait', call_id: 'w2', arguments: '{"cell_id":"g14:8","yield_time_ms":10000}' } })
  L({ type: 'response_item', payload: { type: 'function_call_output', call_id: 'w2', output: [{ type: 'input_text', text: 'Script completed\nWall time 0.0 seconds\nOutput:\n' }] } })
  h.run(400)
  assert.strictEqual(h.a.waitingSince, 0)
})

test('Codex: lines appended to a rollout the app keeps open are still read', () => {
  const fs = require('fs')
  const os = require('os')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'da-poll-'))
  const d = new Date()
  const stamp = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
  const F = path.join(dir, `rollout-${stamp}T00-00-00-abc.jsonl`)
  const fd = fs.openSync(F, 'a')
  fs.writeSync(fd, JSON.stringify({ type: 'session_meta', payload: {} }) + '\n')
  const a = new Activity({ root: dir, now: () => Date.now() })
  a.primeOffsets(dir)
  fs.writeSync(fd, JSON.stringify({ type: 'event_msg', payload: { type: 'task_started' } }) + '\n')
  a.pollCodex()
  assert.strictEqual(a.sessions.get(F) && a.sessions.get(F).busy, true)
  fs.closeSync(fd)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('Codex: $DA or /DA typed in a chat calls DA up at once', () => {
  const h = harness()
  const F = 'C:/x/sessions/rollout-4.jsonl'
  const got = []
  h.a.on('summon', f => got.push(f))
  const user = text => h.a.onLine(F, JSON.stringify({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] } }))
  user('# AGENTS.md instructions\nType $DA to call it')
  user('<environment_context>$DA</environment_context>')
  user('fix the /da route')
  user('echo $dashboard')
  h.a.onLine(F, JSON.stringify({ type: 'response_item', payload: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: '$DA' }] } }))
  assert.deepStrictEqual(got, [])
  user('[$da-plugin:DA](<D:\\x (1)\\SKILL.md>)\n')
  user('/DA')
  user('please $DA then fix it')
  for (const v of ['/da', '/Da', '/dA', '$da', '$Da', '$dA']) user(v)
  assert.strictEqual(got.length, 9)
})

test('Codex: an imported old conversation mentioning $DA does not call DA', () => {
  const fs = require('fs')
  const os = require('os')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'da-imp-'))
  const F = path.join(dir, 'rollout-2026-01-01T00-00-00-imp.jsonl')
  const user = t => JSON.stringify({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: t }] } }) + '\n'
  fs.writeFileSync(F, '')
  const a = new Activity({ root: dir, now: () => Date.now() })
  a.primeOffsets(dir)
  const got = []
  a.on('summon', f => got.push(f))
  fs.appendFileSync(F, user('hello') + user('then type $DA in Codex') + user('ok'))
  a.readNew(F)
  assert.deepStrictEqual(got, [])
  fs.appendFileSync(F, user('<environment_context>x</environment_context>') + user('$DA'))
  a.readNew(F)
  assert.deepStrictEqual(got, [F])
  fs.rmSync(dir, { recursive: true, force: true })
})

test('Codex: a Plan mode question asked from inside a script waits for the click', () => {
  let now = 1_000_000
  const a = new Activity({ root: 'x', now: () => now })
  const F = 'rollout-2026-01-01T00-00-00-q.jsonl'
  const line = o => a.onLine(F, JSON.stringify(o))
  line({ type: 'turn_context', payload: { approval_policy: 'never', approvals_reviewer: 'auto_review' } })
  line({ type: 'event_msg', payload: { type: 'task_started' } })
  line({ type: 'response_item', payload: { type: 'custom_tool_call', call_id: 'q1', name: 'exec', input: 'const r = await tools.request_user_input({questions:[{id:"a",question:"Go on?"}]})' } })
  a.tick()
  assert.ok(a.waitingSince > 0)
  line({ type: 'response_item', payload: { type: 'custom_tool_call_output', call_id: 'q1', output: 'Script completed\nOutput: {"answers":{}}' } })
  a.tick()
  assert.strictEqual(a.waitingSince, 0)
})

test('Codex: an async question card knocks until answered, even after the turn ends', () => {
  let now = 1_000_000
  const a = new Activity({ root: 'x', now: () => now })
  const F = 'rollout-2026-01-01T00-00-00-aq.jsonl'
  const line = o => a.onLine(F, JSON.stringify(o))
  line({ type: 'turn_context', payload: { approval_policy: 'on-request', approvals_reviewer: 'user' } })
  line({ type: 'event_msg', payload: { type: 'task_started' } })
  line({ type: 'response_item', payload: { type: 'function_call', call_id: 'cq', name: 'request_user_input_async', arguments: '{"questions":[{"title":"Go on?","options":["Yes","No"]}]}' } })
  line({ type: 'response_item', payload: { type: 'function_call_output', call_id: 'cq', output: '{"accepted":true}' } })
  line({ type: 'response_item', payload: { type: 'function_call', call_id: 's1', name: 'sleep', arguments: '{"duration_ms":60000}' } })
  now += 5000
  a.tick()
  assert.strictEqual(a.waitingSince, 1_000_000)
  line({ type: 'event_msg', payload: { type: 'task_complete' } })
  now += 5000
  a.tick()
  assert.strictEqual(a.waitingSince, 1_000_000)
  // context Codex adds is not an answer
  line({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '<environment_context>x</environment_context>' }] } })
  a.tick()
  assert.strictEqual(a.waitingSince, 1_000_000)
  line({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '<send_user_message_question_reply>\n[{"questionItemId":"[\\"request_user_input_async\\",\\"cq\\",0]","answer":"Yes"}]\n</send_user_message_question_reply>' }] } })
  a.tick()
  assert.strictEqual(a.waitingSince, 0)
})

test('called from Codex, DA ignores Claude Code; called from Claude Code, it ignores Codex', () => {
  const a = new Activity({ root: 'x', now: () => 1 })
  const codex = 'C:/c/sessions/2026/01/01/rollout-2026-01-01T00-00-00-abc.jsonl'
  const claude = 'C:/u/.claude/projects/p/0f55f554-5e45-4860-9f80-2fc1798f82d5.jsonl'
  assert.ok(a.counts(codex) && a.counts(claude))
  a.setAgent('codex')
  assert.ok(a.counts(codex) && !a.counts(claude))
  a.setAgent('claude')
  assert.ok(!a.counts(codex) && a.counts(claude))
})

test('a call from Codex claims the latest Codex chat, never a busier Claude Code one', () => {
  let now = 1_000_000
  const a = new Activity({ root: 'x', now: () => now })
  const codex = 'rollout-2026-01-01T00-00-00-abc.jsonl'
  const claude = '0f55f554-5e45-4860-9f80-2fc1798f82d5.jsonl'
  a.onLine(codex, JSON.stringify({ type: 'event_msg', payload: { type: 'task_started' } }))
  a.onLine(codex, JSON.stringify({ type: 'response_item', payload: { type: 'function_call', call_id: 'c1', name: 'exec_command', arguments: '{}' } }))
  now += 3000
  a.onLine(claude, JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: {} }] } }))
  assert.strictEqual(a.claimRecent(15000, 'codex'), codex)
})

test('a question to the person starts the "needs your click" clock', () => {
  const h = harness()
  h.prompt()
  h.run(1000)
  assert.strictEqual(h.a.waitingSince, 0)
  const q = h.tool('AskUserQuestion')
  const asked = h.now()
  h.run(5000)
  assert.strictEqual(h.a.waitingSince, asked)
  h.result(q)
  h.run(400)
  assert.strictEqual(h.a.waitingSince, 0)
})

test('Codex: a command asking to leave the sandbox waits for Allow, unless auto review answers', () => {
  for (const reviewer of ['user', 'auto_review']) {
    const h = harness()
    const F = 'C:/x/sessions/rollout-1.jsonl'
    const L = o => h.a.onLine(F, JSON.stringify(o))
    L({ type: 'turn_context', payload: { approval_policy: 'on-request', approvals_reviewer: reviewer } })
    L({ type: 'event_msg', payload: { type: 'task_started' } })
    L({ type: 'response_item', payload: { type: 'custom_tool_call', name: 'exec', call_id: 'c1', input: 'tools.exec_command({cmd:"x", sandbox_permissions:"require_escalated"})' } })
    const at = h.now()
    h.run(3000)
    assert.strictEqual(h.a.waitingSince, reviewer === 'user' ? at : 0, reviewer)
    L({ type: 'response_item', payload: { type: 'custom_tool_call_output', call_id: 'c1', output: 'ok' } })
    h.run(400)
    assert.strictEqual(h.a.waitingSince, 0)
  }
})

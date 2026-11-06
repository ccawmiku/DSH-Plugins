import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Context } from '@deepseek-ai/cordis'
import LlmRuntime, { BlockAssembler, LlmAdapter, LlmError, createUserMessage } from '@deepseek-ai/dsh-llm'
import { Session, SessionId } from '@deepseek-ai/dsh-session'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '@deepseek-ai/dsh-agent-loop-testkit'
import * as plugin from '../lib/index.js'

const filtered = { type: 'finish', reason: { kind: 'error', failure: { code: 'PI_AI_ERROR', message: 'Response incomplete: content_filter' } } }
const stop = { type: 'finish', reason: { kind: 'stop' } }
const usage = { type: 'usage', usage: { inputTokens: 12, outputTokens: 7 } }
const text = (value, index = 0) => [
  { type: 'block-start', index, blockType: 'text' },
  { type: 'text-delta', index, text: value },
]
const tool = (index = 1) => [
  { type: 'block-start', index, blockType: 'tool-call' },
  { type: 'tool-call-delta', index, id: 'test-call', name: 'test_tool', argumentsDelta: '{"x":' },
  { type: 'block-end', index, block: { type: 'tool-call', id: 'test-call', name: 'test_tool', arguments: '{"x":1}' } },
]
async function* chunks(values) { yield* values }
const collect = source => Array.fromAsync(source)
const assemble = values => {
  const assembler = new BlockAssembler()
  values.forEach(chunk => assembler.push(chunk))
  return assembler
}
const user = value => createUserMessage({ content: [{ type: 'text', text: value }], source: { kind: 'user' } })

class ScriptedAdapter extends LlmAdapter {
  requests = []
  constructor(script) { super(); this.script = [...script] }
  resolveModel(provider, model) { return Promise.resolve({ provider, id: model, name: model }) }
  async *stream(options) {
    this.requests.push(options)
    const value = this.script.shift()
    if (!value) throw new Error('unexpected extra model call')
    if (typeof value === 'function') yield* value(options)
    else yield* value
  }
}

test('keeps open text, reasoning, authoritative block-end and usage on filtered completion', async () => {
  const input = [
    { type: 'reasoning-delta', index: 0, text: '思考内容' },
    ...text('已收到的回答', 1),
    { type: 'block-end', index: 1, block: { type: 'text', text: '已收到的完整回答' } },
    usage, { ...filtered, replayState: { response: { id: 'failed-id' } } },
  ]
  const output = await collect(plugin.keepPartial(chunks(input)))
  assert.deepEqual(output.slice(0, -1), input.slice(0, -1))
  assert.deepEqual(output.at(-1), stop)
  assert.deepEqual(assemble(output).blocks(), [{ type: 'reasoning', text: '思考内容' }, { type: 'text', text: '已收到的完整回答' }])
  assert.deepEqual(assemble(output).usage, usage.usage)
  assert.equal(assemble(output).replayState, undefined)
})

test('yields text before waiting for the terminal event', async () => {
  let finishReached = false
  async function* source() {
    yield* text('immediate')
    finishReached = true
    yield filtered
  }
  const stream = plugin.keepPartial(source())[Symbol.asyncIterator]()
  assert.equal((await stream.next()).value.type, 'block-start')
  assert.equal((await stream.next()).value.text, 'immediate')
  assert.equal(finishReached, false)
  assert.deepEqual((await stream.next()).value, stop)
  await stream.return()
})

test('drops both closed and partial tools from a recovered response, retaining following text', async () => {
  const input = [...text('prefix'), ...tool(1), ...text('suffix', 2),
    { type: 'tool-call-delta', index: 3, id: 'partial', name: 'test_tool', argumentsDelta: '{' }, usage, filtered]
  const output = await collect(plugin.keepPartial(chunks(input)))
  assert.deepEqual(assemble(output).blocks(), [{ type: 'text', text: 'prefix' }, { type: 'text', text: 'suffix' }])
  assert.equal(output.some(c => c.type === 'tool-call-delta'), false)
  assert.deepEqual(output.at(-1), stop)
})

for (const reason of [
  { kind: 'stop' }, { kind: 'tool-calls' }, { kind: 'max-tokens' },
  { kind: 'error', failure: { code: 'AUTH', message: '401 Unauthorized' } },
  { kind: 'error', failure: { code: 'TIMEOUT', message: 'timeout' } },
  { kind: 'error', failure: { code: 'PI_AI_ERROR', message: 'Response incomplete: max_output_tokens' } },
  { kind: 'error', failure: { code: 'PI_AI_ERROR', message: 'Provider finish_reason: content_filter' } },
  { kind: 'aborted', failure: { code: 'ABORTED', message: 'Response incomplete: content_filter' } },
]) {
  test(`preserves normal/unrelated terminal ${JSON.stringify(reason)}`, async () => {
    const input = [...text('prefix'), ...tool(), ...text('suffix', 2), usage, { type: 'finish', reason, replayState: { response: 'original' } }]
    assert.deepEqual(await collect(plugin.keepPartial(chunks(input))), input)
  })
}

test('does not turn empty, whitespace-only or tool-only responses into success', async () => {
  for (const prefix of [[], text('  \n'), tool()]) {
    const input = [...prefix, usage, filtered]
    assert.deepEqual(await collect(plugin.keepPartial(chunks(input))), input)
  }
})

test('caller cancellation takes precedence', async () => {
  const controller = new AbortController()
  async function* source() { yield* text('partial'); controller.abort(); yield filtered }
  assert.deepEqual((await collect(plugin.keepPartial(source(), controller.signal))).at(-1), filtered)
})

test('consumer early return closes the upstream iterator', async () => {
  let closed = false
  async function* source() { try { yield* text('partial'); yield filtered } finally { closed = true } }
  const stream = plugin.keepPartial(source())[Symbol.asyncIterator]()
  await stream.next()
  await stream.return()
  assert.equal(closed, true)
})

test('concurrent requests keep independent content', async () => {
  const outputs = await Promise.all(['one', 'two'].map(value => collect(plugin.keepPartial(chunks([...text(value), filtered])))))
  assert.deepEqual(outputs.map(output => assemble(output).blocks()[0].text), ['one', 'two'])
})

test('real LlmRuntime normalizes adapter throws before middleware; unloading restores original failure', async () => {
  const ctx = new Context()
  try {
    await ctx.plugin(LlmRuntime)
    const adapter = new ScriptedAdapter(Array.from({ length: 2 }, () => async function* () {
      yield* text('saved')
      throw new LlmError('Response incomplete: content_filter', 'PI_AI_ERROR')
    }))
    ctx.llm.registerAdapter(['mock'], adapter)
    const fiber = await ctx.plugin(plugin, { enabled: true, providers: [] })
    const request = { provider: 'mock', model: 'mock', messages: [] }
    assert.deepEqual((await collect(ctx.llm.stream(request))).at(-1), stop)
    await fiber.dispose()
    assert.deepEqual((await collect(ctx.llm.stream(request))).at(-1), filtered)
  } finally { await ctx.fiber.dispose() }
})

test('disabled plugin and provider restriction preserve the failure', async () => {
  for (const config of [{ enabled: false, providers: [] }, { enabled: true, providers: ['other'] }]) {
    const ctx = new Context()
    try {
      await ctx.plugin(LlmRuntime)
      ctx.llm.registerAdapter(['mock'], new ScriptedAdapter([[...text('partial'), filtered]]))
      await ctx.plugin(plugin, config)
      assert.deepEqual((await collect(ctx.llm.stream({ provider: 'mock', model: 'mock', messages: [] }))).at(-1), filtered)
    } finally { await ctx.fiber.dispose() }
  }
})

test('real AgentLoop commits a normal message, survives replay and carries it into the next request', async () => {
  const ctx = new Context()
  try {
    await mountAgentLoopTestDependencies(ctx)
    const adapter = new ScriptedAdapter([[...text('保留这段回答'), ...tool(), usage, filtered], [...text('下一轮正常'), stop]])
    ctx.llm.registerAdapter(['mock'], adapter)
    await ctx.plugin(plugin, { enabled: true, providers: [] })
    const harness = await mountAgentLoopTestHarness(ctx)
    const agent = await harness.create(SessionId('keep-partial-integration'), { provider: 'mock', model: 'mock' })
    agent.followup(user('第一轮'))
    await agent.whenIdle()
    const events = agent.session.snapshotEvents()
    const message = events.find(event => event.type === 'assistant/message')
    assert.deepEqual(message.data.message.content, [{ type: 'text', text: '保留这段回答' }])
    assert.deepEqual(message.data.usage, usage.usage)
    assert.equal(message.data.interrupted, undefined)
    assert.equal(events.some(event => ['assistant/attempt', 'llm/retry'].includes(event.type)), false)
    assert.equal(events.find(event => event.type === 'turn/end').data.reason.kind, 'completed')
    // The same committed event data reconstructs a fresh session after reload.
    const restored = Session.create(SessionId('reloaded'), JSON.parse(JSON.stringify(events)))
    assert.deepEqual(restored.snapshotEvents().find(event => event.type === 'assistant/message').data.message.content, message.data.message.content)
    agent.followup(user('继续聊'))
    await agent.whenIdle()
    assert.equal(adapter.requests.length, 2)
    assert.ok(adapter.requests[1].messages.some(message => message.role === 'assistant' && message.content.some(block => block.type === 'text' && block.text === '保留这段回答')))
    assert.equal(agent.session.snapshotEvents().filter(event => event.type === 'assistant/message').length, 2)
  } finally { await ctx.fiber.dispose() }
})

test('real AgentLoop with plugin disabled reproduces discarded content', async () => {
  const ctx = new Context()
  try {
    await mountAgentLoopTestDependencies(ctx)
    ctx.llm.registerAdapter(['mock'], new ScriptedAdapter([[...text('disappears'), filtered]]))
    await ctx.plugin(plugin, { enabled: false, providers: [] })
    const harness = await mountAgentLoopTestHarness(ctx)
    const agent = await harness.create(SessionId('original-behavior'), { provider: 'mock', model: 'mock' })
    agent.followup(user('test'))
    await agent.whenIdle()
    const events = agent.session.snapshotEvents()
    assert.equal(events.some(event => event.type === 'assistant/message'), false)
    assert.equal(events.some(event => event.type === 'assistant/attempt'), true)
  } finally { await ctx.fiber.dispose() }
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { Context } from '@deepseek-ai/cordis'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import * as PiAi from '@deepseek-ai/dsh-llm-pi-ai'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '@deepseek-ai/dsh-agent-loop-testkit'
import * as plugin from '../lib/index.js'

test('actual Responses SSE → pi-ai → DSH → durable message and next-turn wire history', { timeout: 15000 }, async () => {
  const requests = []
  const server = createServer(async (req, res) => {
    const parts = []
    for await (const part of req) parts.push(part)
    requests.push(JSON.parse(Buffer.concat(parts).toString()))
    const filtered = requests.length === 1
    const value = filtered ? '这段文字应保留' : '下一轮正常响应'
    const item = { id: `msg_${requests.length}`, type: 'message', role: 'assistant', status: 'in_progress', content: [] }
    const response = { id: `resp_${requests.length}`, object: 'response', model: 'fixture-model', status: 'in_progress', output: [] }
    const events = [
      { type: 'response.created', response },
      { type: 'response.output_item.added', output_index: 0, item },
      { type: 'response.content_part.added', item_id: item.id, output_index: 0, content_index: 0, part: { type: 'output_text', text: '', annotations: [] } },
      { type: 'response.output_text.delta', item_id: item.id, output_index: 0, content_index: 0, delta: value },
    ]
    if (!filtered) events.push({ type: 'response.output_item.done', output_index: 0, item: { ...item, status: 'completed', content: [{ type: 'output_text', text: value, annotations: [] }] } })
    events.push({
      type: filtered ? 'response.incomplete' : 'response.completed',
      response: { ...response, status: filtered ? 'incomplete' : 'completed',
        ...(filtered ? { incomplete_details: { reason: 'content_filter' } } : {}),
        output: [{ ...item, status: filtered ? 'incomplete' : 'completed', content: [{ type: 'output_text', text: value, annotations: [] }] }],
        usage: { input_tokens: 12, output_tokens: 7, total_tokens: 19 },
      },
    })
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    for (const [sequence_number, event] of events.entries()) res.write(`event: ${event.type}\ndata: ${JSON.stringify({ ...event, sequence_number })}\n\n`)
    res.end()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const ctx = new Context()
  try {
    await mountAgentLoopTestDependencies(ctx)
    // Isolated in-memory fixture key, never an actual account credential.
    await ctx.provide('credentials', { resolve: async () => ({ value: 'local-fixture-key' }), listRecords: async () => [] })
    await ctx.plugin(PiAi, { providers: { fixture: {
      api: 'openai-responses', baseURL: `http://127.0.0.1:${server.address().port}/v1`,
      apiKeyEnv: 'LOCAL_FIXTURE_KEY', models: [{ id: 'fixture-model' }],
      transport: 'sse',
    } } })
    await ctx.plugin(plugin, { enabled: true, providers: [] })
    const harness = await mountAgentLoopTestHarness(ctx)
    const agent = await harness.create(SessionId('real-responses-wire'), { provider: 'fixture', model: 'fixture-model' })
    const send = text => agent.followup(createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } }))
    send('第一轮')
    await agent.whenIdle()
    const events = agent.session.snapshotEvents()
    const saved = events.find(event => event.type === 'assistant/message')
    assert.ok(saved, JSON.stringify(events.map(event => ({ type: event.type, data: event.type === 'turn/end' ? event.data : undefined }))))
    assert.deepEqual(saved.data.message.content, [{ type: 'text', text: '这段文字应保留' }])
    assert.equal(saved.data.message.source.replayState, undefined)
    assert.equal(events.find(event => event.type === 'turn/end').data.reason.kind, 'completed')
    send('继续')
    await agent.whenIdle()
    assert.equal(requests.length, 2)
    assert.ok(JSON.stringify(requests[1].input).includes('这段文字应保留'))
    assert.equal(agent.session.snapshotEvents().filter(event => event.type === 'assistant/message').length, 2)
  } finally {
    await ctx.fiber.dispose()
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
  }
})

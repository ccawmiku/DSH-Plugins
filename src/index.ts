import type { Context } from '@deepseek-ai/cordis'
import Schema from '@deepseek-ai/schemastery'
import { BlockAssembler } from '@deepseek-ai/dsh-llm'
import type { GenerateOptions, StreamChunk } from '@deepseek-ai/dsh-llm'

export const name = 'response-keep-partial'
export const inject = ['llm']

export interface Config {
  enabled: boolean
  providers: string[]
}

export const Config: Schema<Config> = Schema.object({
  enabled: Schema.boolean().default(true).description('保留 Responses content_filter 前已收到的内容，并正常结束本轮。'),
  providers: Schema.array(Schema.string()).default([]).description('限定供应商 ID；留空适用于所有供应商。'),
})

/** Match only the diagnostic emitted by pi-ai's Responses adapter. */
function isFilteredIncomplete(chunk: StreamChunk): boolean {
  return chunk.type === 'finish'
    && chunk.reason.kind === 'error'
    && chunk.reason.failure.code === 'PI_AI_ERROR'
    && /^Response incomplete:\s*content_filter\s*$/i.test(chunk.reason.failure.message)
}

function toolIndex(chunk: StreamChunk): number | undefined {
  if (chunk.type === 'tool-call-delta'
    || (chunk.type === 'block-start' && chunk.blockType === 'tool-call')
    || (chunk.type === 'block-end' && chunk.block.type === 'tool-call')) return chunk.index
  return undefined
}

/**
 * Keep streaming text immediately. From the first tool chunk onward, defer the
 * tail until the outcome is known. This preserves normal chunk ordering while
 * ensuring a filtered response cannot commit or execute any of its tool calls.
 * All state belongs to this invocation, so concurrent sessions stay isolated.
 */
export async function* keepPartial(
  source: AsyncIterable<StreamChunk>,
  signal?: AbortSignal,
): AsyncIterable<StreamChunk> {
  const assembler = new BlockAssembler()
  const toolIndexes = new Set<number>()
  const deferred: StreamChunk[] = []
  let buffering = false

  for await (const chunk of source) {
    assembler.push(chunk)
    const index = toolIndex(chunk)
    if (index !== undefined) {
      toolIndexes.add(index)
      buffering = true
    }

    if (chunk.type === 'finish') {
      const recover = !signal?.aborted && isFilteredIncomplete(chunk)
        && assembler.interruptedBlocks().length > 0
      for (const pending of deferred) {
        if (!recover || !('index' in pending) || !toolIndexes.has(pending.index)) yield pending
      }
      deferred.length = 0
      // Discard failed native replay metadata: future requests should replay the
      // retained text, rather than an incomplete response id or native status.
      yield recover ? { type: 'finish', reason: { kind: 'stop' } } : chunk
      return
    }

    if (buffering) deferred.push(chunk)
    else yield chunk
  }
  // Preserve the source behavior if a nonconforming middleware omits finish.
  yield* deferred
}

/** Install a reversible llm/stream middleware; no host files are patched. */
export function apply(ctx: Context, config: Config = { enabled: true, providers: [] }): void {
  if (!config.enabled) return
  const providers = new Set(config.providers)
  ctx.on('llm/stream', (options: GenerateOptions, next: () => AsyncIterable<StreamChunk>) => {
    const source = next()
    if (providers.size > 0 && !providers.has(options.provider)) return source
    return keepPartial(source, options.signal)
  })
}

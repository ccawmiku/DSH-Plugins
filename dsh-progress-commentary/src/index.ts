/** Prompt-only, provider-neutral progress guidance through DSH's logged context registry. */
import { readFileSync } from 'node:fs'
import type { Context, Volatile } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-system-prompt'
import type {} from '@deepseek-ai/dsh-agent'
import type { Session } from '@deepseek-ai/dsh-session'

/** Default policy adapted from custom collaborative progress instructions. */
export const defaultPolicy = readFileSync(new URL('../prompts/commentary.md', import.meta.url), 'utf8').trim()

/** Fields editable from the standard Plugins configuration form. */
export interface Config {
  enabled: Volatile<boolean>
  instructions: Volatile<string>
  intervalSeconds: Volatile<number>
}

/** No provider or credential is needed: all text is generated in the main model's existing calls. */
export const Config = z.object({
  enabled: z.boolean().default(true).description('启用编程协作进度播报').volatile(),
  instructions: z.string().default(defaultPolicy).description('进度播报规则；留空时不注入').volatile(),
  intervalSeconds: z.natural().min(30).max(86400).default(180).description('连续没有公开进度的提醒间隔（秒）；默认 3 分钟，仅在下一次模型响应前提醒').volatile(),
})

/** This plugin needs only the official prompt context registry. */
export const inject = ['systemPrompt']

/**
 * Register a required, durable runtime context so complete-persona presets cannot silently discard it.
 * @param ctx - Cordis lifecycle owner.
 * @param config - live fields captured by each prompt assembly, never by a separate model request.
 */
export function apply(ctx: Context, config: Config): void {
  // Track only actual public assistant text. Reasoning, translations and injected reminders do not
  // satisfy the update. A WeakMap keeps simultaneous parent/child Sessions independent without leaks.
  const activity = new WeakMap<Session, { turn: number; lastTextAt: number }>()
  ctx.on('session/event', (session, event) => {
    if (event.type === 'turn/start') activity.set(session, { turn: event.data.turn, lastTextAt: Date.now() })
    else if (event.type === 'turn/end') activity.delete(session)
    else if (event.type === 'assistant/message') {
      if (event.data.message.content.some(block => block.type === 'text' && block.text.trim())) {
        activity.set(session, { turn: event.data.turn, lastTextAt: Date.now() })
      }
    }
  })
  ctx.effect(() => ctx.systemPrompt.context({
    name: 'dsh-progress-commentary',
    order: 700,
    required: true,
    interpolate: false,
    text: ({ agent }) => {
      if (!config.enabled.get()) return ''
      const policy = config.instructions.get().trim()
      if (!policy) return ''
      const state = agent && activity.get(agent.session)
      const due = state && Date.now() - state.lastTextAt >= config.intervalSeconds.get() * 1000
      const reminder = due
        ? '\n\n【进度提醒】用户已有一段时间未收到进展汇报。请给出一句简短自然的阶段性进展更新，说明已完成什么、发现了什么或接下来要解决的问题。无需列举细碎命令，保持自然交流，随后继续执行任务。'
        : ''
      return `${policy}${reminder}`
    },
  }))
}

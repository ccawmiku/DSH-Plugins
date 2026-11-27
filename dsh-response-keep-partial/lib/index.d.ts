import type { Context } from '@deepseek-ai/cordis';
import Schema from '@deepseek-ai/schemastery';
import type { StreamChunk } from '@deepseek-ai/dsh-llm';
export declare const name = "response-keep-partial";
export declare const inject: string[];
export interface Config {
    enabled: boolean;
    providers: string[];
}
export declare const Config: Schema<Config>;
/**
 * Keep streaming text immediately. From the first tool chunk onward, defer the
 * tail until the outcome is known. This preserves normal chunk ordering while
 * ensuring a filtered response cannot commit or execute any of its tool calls.
 * All state belongs to this invocation, so concurrent sessions stay isolated.
 */
export declare function keepPartial(source: AsyncIterable<StreamChunk>, signal?: AbortSignal): AsyncIterable<StreamChunk>;
/** Install a reversible llm/stream middleware; no host files are patched. */
export declare function apply(ctx: Context, config?: Config): void;

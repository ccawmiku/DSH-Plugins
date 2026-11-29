// src/index.ts
import { readFileSync } from "node:fs";
import z from "@deepseek-ai/schemastery";
var defaultPolicy = readFileSync(new URL("../prompts/commentary.md", import.meta.url), "utf8").trim();
var Config = z.object({
  enabled: z.boolean().default(true).description("\u542F\u7528\u7F16\u7A0B\u534F\u4F5C\u8FDB\u5EA6\u64AD\u62A5").volatile(),
  instructions: z.string().default(defaultPolicy).description("\u8FDB\u5EA6\u64AD\u62A5\u89C4\u5219\uFF1B\u7559\u7A7A\u65F6\u4E0D\u6CE8\u5165").volatile(),
  intervalSeconds: z.natural().min(30).max(86400).default(180).description("\u8FDE\u7EED\u6CA1\u6709\u516C\u5F00\u8FDB\u5EA6\u7684\u63D0\u9192\u95F4\u9694\uFF08\u79D2\uFF09\uFF1B\u9ED8\u8BA4 3 \u5206\u949F\uFF0C\u4EC5\u5728\u4E0B\u4E00\u6B21\u6A21\u578B\u54CD\u5E94\u524D\u63D0\u9192").volatile()
});
var inject = ["systemPrompt"];
function apply(ctx, config) {
  const activity = /* @__PURE__ */ new WeakMap();
  ctx.on("session/event", (session, event) => {
    if (event.type === "turn/start") activity.set(session, { turn: event.data.turn, lastTextAt: Date.now() });
    else if (event.type === "turn/end") activity.delete(session);
    else if (event.type === "assistant/message") {
      if (event.data.message.content.some((block) => block.type === "text" && block.text.trim())) {
        activity.set(session, { turn: event.data.turn, lastTextAt: Date.now() });
      }
    }
  });
  ctx.effect(() => ctx.systemPrompt.context({
    name: "dsh-progress-commentary",
    order: 700,
    required: true,
    interpolate: false,
    text: ({ agent }) => {
      if (!config.enabled.get()) return "";
      const policy = config.instructions.get().trim();
      if (!policy) return "";
      const state = agent && activity.get(agent.session);
      const due = state && Date.now() - state.lastTextAt >= config.intervalSeconds.get() * 1e3;
      const reminder = due ? "\n\n\u3010\u8FDB\u5EA6\u63D0\u9192\u3011\u7528\u6237\u5DF2\u6709\u4E00\u6BB5\u65F6\u95F4\u672A\u6536\u5230\u8FDB\u5C55\u6C47\u62A5\u3002\u8BF7\u7ED9\u51FA\u4E00\u53E5\u7B80\u77ED\u81EA\u7136\u7684\u9636\u6BB5\u6027\u8FDB\u5C55\u66F4\u65B0\uFF0C\u8BF4\u660E\u5DF2\u5B8C\u6210\u4EC0\u4E48\u3001\u53D1\u73B0\u4E86\u4EC0\u4E48\u6216\u63A5\u4E0B\u6765\u8981\u89E3\u51B3\u7684\u95EE\u9898\u3002\u65E0\u9700\u5217\u4E3E\u7EC6\u788E\u547D\u4EE4\uFF0C\u4FDD\u6301\u81EA\u7136\u4EA4\u6D41\uFF0C\u968F\u540E\u7EE7\u7EED\u6267\u884C\u4EFB\u52A1\u3002" : "";
      return `${policy}${reminder}`;
    }
  }));
}
export {
  Config,
  apply,
  defaultPolicy,
  inject
};
//# sourceMappingURL=index.js.map

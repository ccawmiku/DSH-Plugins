# DSH Responses 内容保留插件

`dsh-response-keep-partial` 0.1.1，适配 DSH **0.2.2-rc.1**，并兼容 **0.2.2-alpha.2**，Node.js ≥24.9.0。

当 Responses 接口已经输出文字，最后却返回 `Response incomplete: content_filter` 时，插件让 DSH 把已收到的正文、思考内容和用量正常保存为本轮回复。文字不会因这个错误回撤，本轮正常结束；刷新后仍在，下一轮也能引用这些内容。

## 安装与开启

将 `dsh-response-keep-partial-0.1.1.tgz` 放到运行 DSH 的机器，在安装包所在目录执行：

```sh
dsh plugin --profile web add ./dsh-response-keep-partial-0.1.1.tgz
```

然后重启 DSH。安装后默认开启，不需要修改模型、接口地址或 API Key。运行在 Debian 上的 DSH，应在 Debian 中安装；Windows 本地的 DSH，则在 Windows 中安装。使用其他 profile 时，把 `web` 换成对应名称。

插件配置：

| 配置 | 默认值 | 含义 |
| --- | --- | --- |
| `enabled` | `true` | 开启内容保留；改为 `false` 后恢复原行为。 |
| `providers` | `[]` | 留空覆盖所有供应商；也可以填写 DSH 的供应商 ID，只对这些供应商生效。 |

支持 DSH 插件管理界面的启用/停用；手动配置可以在相应的 `cordis.patch.yml` 中覆盖插件行，例如：

```yaml
- id: dsh-response-keep-partial
  config:
    enabled: false
    providers: []
```

手动修改后重启 DSH 生效。卸载：

```sh
dsh plugin --profile web remove dsh-response-keep-partial
```

## 具体行为

- 正文和思考按原样保留，不追加错误文案，不发起补写请求；由你正常发送下一轮消息。
- 仅识别 pi-ai Responses 适配器的 `PI_AI_ERROR` / `Response incomplete: content_filter`，其他错误及取消操作保留原处理。
- 完全没有文字、仅有空白或仅有工具调用时，仍保留错误，避免制造空的正常回复。
- 该次被过滤响应中的工具调用全部丢弃，不执行，也不伪造工具结果。正常成功响应中的工具调用保持原行为。
- 为判断工具调用所属响应是否正常，从首个工具片段开始暂存后续片段，到终止事件时释放。因此工具调用及其后的文字会略晚显示；首个工具片段之前的正文仍即时显示。
- 用量保留；失败响应的原生 replay 元数据不进入下一轮，下一轮使用已保存文字构造历史。
- 不修改 DSH 核心、上游接口、鉴权配置或原有会话；卸载后，已保存的文字仍是标准 DSH 消息。
- 只保留服务端已经发送的内容，不恢复被过滤后未发送的部分，也不能找回安装前已经回撤且没有保存的消息。

## 验证

2026-11-06 使用 npm 发布的 DSH `0.2.2-rc.1` 包，以及其解析出的 `@earendil-works/pi-ai` `1.5.0`，完成 20 项测试；另在 DSH `0.2.2-alpha.2` 独立依赖环境运行同一套 20 项测试，全部通过：

- 最新版真实 Agent Loop：消息正常提交、回合正常结束、不会走失败回撤；下一轮模型请求带上保留内容。
- 标准 Session 事件经 JSON 序列化并重建后，消息内容保留。
- 本地 HTTP 服务返回真实 `response.incomplete` / `content_filter` SSE，经原版 pi-ai Responses 解析器、DSH 适配器和 Agent Loop，验证保存及下一轮 HTTP 请求历史。
- 正常响应、令牌上限、其他错误、关闭/卸载插件、供应商限定、并发会话、取消和流清理。
- 截断/完整工具调用不会因过滤恢复而执行；正常响应的片段顺序保持一致。

以上为本地模拟响应及真实 DSH 后端集成验证，未连接你的付费模型接口，也未安装到现有 Debian 服务。浏览器界面未做人工实测。

## 开发

```sh
npm ci --ignore-scripts
npm run check
mkdir -p dist
npm run pack:plugin
```

源码在 `src/index.ts`；构建产物在 `lib/`；测试在 `tests/`。安装包只包含运行文件、源码和说明，不包含依赖目录、测试凭据或参考下载。

## 实现依据

使用官方可撤销的 `llm/stream` waterfall，在原版 Agent Loop 判断失败之前，把指定终止错误改成 `stop`。正文随后由 DSH 自己提交为标准 `assistant/message`，所以历史保存、刷新和续聊走原生链路。

- [DSH 官方架构与插件机制](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/architecture.md)
- [DSH LLM 服务与流式扩展点](https://github.com/deepseek-ai/deepseek-harness/tree/master/packages/llm/llm)
- [DSH pi-ai 适配器](https://github.com/deepseek-ai/deepseek-harness/tree/master/packages/llm/llm-pi-ai)

后续 DSH 若改变错误码、错误文案或流式协议，需要重新验证兼容性。

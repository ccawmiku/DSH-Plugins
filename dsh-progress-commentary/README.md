# DSH 进度说明插件

通过 DSH 的 `systemPrompt.context()` 注册会话上下文，指导主模型在长任务中用自然语言报告进展。一次长间隔后，提醒会在下一次已有的模型请求前生效。已保存的消息由 DSH 管理。

## 安装

包清单支持 Node.js ≥ 24.9.0 和 DSH ≥ 0.2.1-rc.2、< 0.3.0。取得下方构建的包，或使用仓库内安装包。 [dsh-progress-commentary-0.2.2.tgz](dist/dsh-progress-commentary-0.2.2.tgz)

```sh
dsh plugin --profile web add /path/to/dsh-progress-commentary-0.2.2.tgz
```

插件默认启用。在 DSH 中将「收起后显示的回复」设为「全部回复」，可在折叠过程后继续查看中间的 assistant 消息。

## 配置

| 字段 | 默认值 | 用途 |
| --- | --- | --- |
| `enabled` | `true` | 启用规则注入 |
| `instructions` | 内置中文提示词 | 设置规则及语言，清空后停止注入 |
| `intervalSeconds` | `180` | 无公开回复的提醒间隔，取值 30–86400 秒 |

计时按会话独立维护。公开 assistant 文字重置间隔，推理文本和提醒不计入。执行工具期间，提醒等待下一次模型响应才会生效。0.2.2 起通过 `instructions` 指定语言。

## 开发与卸载

```sh
npm ci --ignore-scripts
npm run build
npm run pack:plugin
```

本目录的 `dist/` 存放安装包。包内保留默认提示词、语言资源和许可文件。卸载命令为 `dsh plugin --profile web remove dsh-progress-commentary`。 [提示词来源](prompts/SOURCES.md) · [第三方声明](THIRD_PARTY_NOTICES.md) · [Apache-2.0](LICENSE)

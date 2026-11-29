# DSH 聊天进度插件（archive 分支）

> 本分支是原“DSH 聊天进度与公开思考翻译”工程的归档。
>
> - `dsh-reasoning-translation` **已从本分支移除**；需要旧源码或安装包时从 git 历史中找回。
> - `dsh-progress-commentary` 仍在此维护；其活跃版本已迁移到 [DSH-Plugins](https://github.com/ccawmiku/DSH-Plugins) 仓库的 `dsh-progress-commentary/` 目录。

| 插件 | 定位 |
| --- | --- |
| `dsh-progress-commentary` **0.2.1** | 引导主模型持续说明进度，优先说明发现与影响，默认沉默约 3 分钟后在下一次响应前提醒，不增加模型请求 |

## 进度说明与表达风格

0.2.1 针对逐条“我查看／我搜索／我调用”的流水账调整了默认引导词和到期提醒。相关检查合并说明，只在发现、方向变化、阻碍或沉默提醒时给简短更新；工具行已经展示的动作通常不再重复。默认 180 秒间隔保持不变。公开来源与 DSH 英文思考的显示实现见 [表达研究](docs/PROMPT-STYLE-RESEARCH.md)。已有自定义 `instructions` 不会被升级覆盖；使用默认规则的安装会加载新提示词。

进度插件安装后默认开启。在 Plugins 中设置 `enabled`、`language` 和 `instructions`；清空规则或关闭开关会停止注入。规则单独保存在 [commentary.md](packages/dsh-progress-commentary/prompts/commentary.md)，原文出处及许可见 [SOURCES.md](packages/dsh-progress-commentary/prompts/SOURCES.md)。卸载命令是 `dsh plugin --profile web remove dsh-progress-commentary`。

### 关于进度插件没有反应

它通过 `systemPrompt.context({ required: true })` 注入规则，不会把 reasoning 自动转成公开回复。当前本机会话中已确认规则存在，但最近几轮工具步骤没有普通文本，模型主要在最终回答才输出普通文本。因此仅靠静态提示词不能保证 Codex 式播报。0.2.0 已增加按 Session 统计公开说明的沉默时间：默认 180 秒后在下一次已有响应前明确提醒持续更新，真正输出公开文字才重置；可在插件配置中修改 `intervalSeconds`。不采用“每 4 步催一次”的频率，也不在工具执行期间新增模型请求。仍无法保证所有模型遵守。

主模型若能交错生成普通文本和工具调用，DSH 可以显示；设置 → 通用 → 收起后显示的回复选“全部回复”可在任务完成后保留。只输出普通文本、没有工具调用的响应可能直接结束回合，插件不伪造工具或追加强制循环。

## 兼容范围

进度插件 0.2.1 的清单接受 **DSH `0.2.1-rc.2` 或 `0.2.1-rc.3`**，Node ≥24.9.0。源码类型检查与集成测试固定在官方提交 `22ddee3792402c3e70ec5f86a63c3e3e895a2f60`（`0.2.1-rc.3`）；此前 Windows 交付记录对 DSH NEXT `2.0.19-next` 内置的 `0.2.1-rc.2` 核查过现有接口，详见 [验证记录](docs/VALIDATION.md)。不建议为安装而绕过官方版本检查。

## 安装

当前安装包位于 `dist/`：

- `dsh-progress-commentary-0.2.1.tgz`

Web／CLI profile：

```sh
dsh plugin --profile web add /绝对路径/dsh-progress-commentary-0.2.1.tgz
```

桌面版请使用 DSH 自带的插件管理器安装本地 `.tgz`，避免用另一套 npm DSH 混写桌面 profile。升级后重启 DSH，让 Host 和浏览器入口一起加载新版本。

## 开发验证

```sh
# 官方 DSH checkout，按其说明准备依赖
# 固定提交：22ddee3792402c3e70ec5f86a63c3e3e895a2f60
pnpm install --ignore-scripts --frozen-lockfile
pnpm exec tsx scripts/generate-typert.ts
pnpm exec tsc -b vendor/loader packages/client/ui-chat/tsconfig.client.json --pretty false

# 本项目；设置 DSH_SOURCE 指向上述 checkout
npm ci --ignore-scripts
npm run check
```

PowerShell 设置路径示例：`$env:DSH_SOURCE='C:\path\to\deepseek-harness'`。未设置时使用 `../dsh-research/deepseek-harness`。

验证包含构建、真实上游 Host／Client 分离类型检查、安装包加载与 Agent Loop。早期架构研究见 [RESEARCH](docs/RESEARCH.md)。
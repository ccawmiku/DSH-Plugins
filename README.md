# DSH 插件

面向 DeepSeek Harness 的四个独立插件，通过各自的 Cordis 补丁注册到 DSH。各插件均需 Node.js 24.9.0 或更新版本。

| 插件 | 用途 | 清单声明的 DSH 版本 |
| --- | --- | --- |
| [Immich](dsh-plugin-immich/README.md) | 在 Web 对话中浏览并选取 Immich 媒体作为附件 | 0.2.1-rc.2、0.2.1-rc.3 |
| [视频输入](dsh-video-input/README.md) | 从加号菜单添加多个本地视频，由模型能力决定直传或抽帧 | 0.2.1-rc.2、0.2.1-rc.3 |
| [进度说明](dsh-progress-commentary/README.md) | 在会话上下文中加入进度说明规则和持续更新提醒 | ≥ 0.2.1-rc.2、< 0.3.0 |
| [Responses 内容保留](dsh-response-keep-partial/README.md) | 在 Responses 流以指定状态结束时保留已接收的内容 | 0.2.2-alpha.2、0.2.2-rc.1 |

## 构建与安装

在选定的插件目录执行：

```sh
npm ci --ignore-scripts
npm run build
npm pack --ignore-scripts
```

`npm pack` 在当前目录生成 `.tgz`。安装方式、FFmpeg 依赖、适用的 DSH profile 和配置字段见各插件说明。更新前核对 DSH 版本与插件清单的兼容范围。

## 验证

Immich 和 Responses 插件各自提供 `npm test`。视频插件的离线集成测试依赖指定版本的 DSH 源码和 FFmpeg，版本与命令见仓库的检查工作流。进度说明插件通过构建和打包检查。Immich 的 CI 还会将重新构建的 `lib/` 与 Git 中的文件比对。 [插件检查](.github/workflows/checks.yml) · [Immich 检查](.github/workflows/immich.yml)

## 许可证

进度说明插件采用 Apache-2.0 并保留了上游版权声明。其余三个插件采用 MIT。 [进度说明许可](dsh-progress-commentary/LICENSE) · [第三方声明](dsh-progress-commentary/THIRD_PARTY_NOTICES.md) · [Immich](dsh-plugin-immich/LICENSE) · [视频输入](dsh-video-input/LICENSE) · [Responses 内容保留](dsh-response-keep-partial/LICENSE)

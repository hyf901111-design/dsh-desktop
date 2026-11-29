# EWork Odyssey 1.8.3

适用于 Apple Silicon Mac。

## 中文

- **继续任务** · 长会话超限后，点击「继续任务」可恢复原请求、工单编号、已保存成果的位置和待办状态，接着完成剩余工作。
- **长会话压缩** · 托管请求接近网关上限时提前压缩。压缩后的自动重试会保留原任务、已保存文件和待办。
- **macOS 更新** · 保留旧版差分索引，修复因索引缺失而停在「下载未完成」的问题。确实无法使用差分索引时可改用完整安装包。
- **关于** · 补齐 1.8.1 和 1.8.2 的中英文更新日志。

## English

- **Continue task** · After a long conversation exceeds the context limit, Continue Task restores the original request, ticket ID, saved file locations, and checklist so work can resume from the last completed step.
- **Long conversation compaction** · Hosted requests compact history as they approach the gateway limits. Automatic retries retain the original task, saved files, and checklist.
- **macOS updates** · Older differential indexes are retained to prevent the download from stopping when an index is missing. The updater can use the full installer when it cannot use the differential index.
- **About** · Added the missing Chinese and English release notes for 1.8.1 and 1.8.2.

## 发布范围

本版提供 macOS Apple Silicon 安装包、标准更新和旧签名兼容更新。安装包沿用既有签名身份，本次跳过 Apple 公证。

管理后台用量重置的服务端修复已上线，对应源码也已合入主分支。

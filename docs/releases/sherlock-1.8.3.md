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

## 发布验证

- 构建提交为 `932833a5157585007b804e3d6ef4f089e36a28e5`。164 项聚焦测试、托管用量重置回归和 TypeScript 类型检查均通过。
- Apple Silicon 标准安装包和旧签名兼容桥均通过签名及完整性校验。标准客户端已在隔离配置中进入主界面，验证新版「关于」、现有值保留、旧配置迁移及与 DSH Desktop 并存。
- 两个正式更新源均显示 1.8.3，内含中英文更新日志。下载入口通过文件名、缓存策略与单段 Range 核对。 [macOS Apple Silicon 安装包](https://updates.evanarts.com/download/EWork-Odyssey-mac-arm64.dmg)
- 以已验证的 1.8.2 ZIP 和公开 blockmap 重建差分包。两个通道均使用单段 Range/206，合成包 SHA-512 与签名构建一致。

| 通道 | 传输字节 | 复用字节 | Range 请求 |
| --- | ---: | ---: | ---: |
| 标准通道 | 84,476,989 | 955,784,380 | 240 |
| 旧签名兼容通道 | 144,063,777 | 982,700,585 | 395 |

- Homebrew Cask 已同步并核验。DMG 的 SHA-256 为 `7a99ff86e146574a72783038edf5fef46b24a45b98fef1d918c5df8aa0c24517`。 [软件源提交](https://github.com/awake-ai-lab/homebrew-tap/commit/25a7ac80d14a2384d8d76383029d1818ee54f7bf)
- R2 精确清理 1.8.1 的 3 个大包。已核验留存的 1.7.5、1.8.0、1.8.1 差分索引及 1.8.2、1.8.3 更新资源。

# 三端差分打包与首次切换检查

2026-12-15 使用保留的 1.9.17 和 1.9.18 桌面发行产物做本地重打包。以[原版发行记录](releases/sherlock-1.9.18.md)为基线。各列均为实际下载的安装包数据，以 MiB 计，不含独立 blockmap、请求头和重试。AppImage 计入内嵌的 blockmap。

| 更新通道 | 已发布 17 → 18 | 新布局 17 → 18 | 降幅 | 已发布 17 → 新布局 18 | 已发布 18 → 新布局 18 |
| --- | ---: | ---: | ---: | ---: | ---: |
| macOS arm64 标准 | 107.92 | 33.41 | 69.0% | 145.63 | 132.49 |
| macOS arm64 兼容 | 158.47 | 59.10 | 62.7% | 197.21 | 181.57 |
| Windows Dev x64 NSIS | 50.42 | 22.40 | 55.6% | 50.86 | 34.59 |
| Linux x64 AppImage | 40.06 | 8.41 | 79.0% | 40.03 | 35.72 |

最后一列单独测量同一版本切换打包布局的代价。实验直接调用下载器，不向用户推送同版本。首次切换时，旧版无法复用重新压缩的大文件和部分归档目录。macOS 的首次下载量可能上升。后续节省取决于实际改动，尤其是插件、运行时、签名和资源更新。Debian 安装用户仍走原有的完整 deb 下载流程。

## 实测范围

- macOS 以两个版本已签名的标准、兼容 ZIP 为输入。逐项核对四份归档的路径、CRC、解压后大小及外部属性。1.9.18 两个通道分别为 113,444 和 240,280 项，均经 ditto 解压和 codesign 深度严格校验。另用冻结的插件依赖构建本机应用，核验签名、包内容和真实主窗口。对照实验保留历史版本的依赖差异。
- Windows 从两版原始安装器提取程序，按新规则处理脚本，重新压缩完整目录并在 Mac 上交叉构建两份 NSIS EXE。检查安装器与内层 7z，核对目标 93,569 个文件和 12,654 个目录。测试包仅用于验证差分，正式发布沿用 Windows 原生签名和安装验收。
- Linux 在 x64 构建环境重打两版 SquashFS，保留 AppImage 运行时，重新生成内嵌 blockmap。检查包装器版本、偏移、桌面入口提取、脚本内容及语法。本次没有在 Windows 或 Linux 桌面执行覆盖安装与重启。
- 三组新布局对照和迁移测试共 12 次。使用项目依赖中的 electron-updater，仅允许单段 HTTP Range，逐一验证重组文件的 SHA-512。新布局连续升级分别发起 234、249、24、24 次请求，下载 35,035,101、61,968,972、23,484,555、8,814,935 字节。完整包分别为 919,537,020、1,005,464,480、823,823,583、903,504,770 字节。

## 发布前复测

每个通道分别使用上一版实际发布的文件和本次最终签名包。ZIP 和 EXE 旁保留各自对应的 .blockmap。不要用重新打包的旧版本替代已发布的基线。

```bash
node scripts/verify-local-differential.mjs "$previous" "$candidate"
```

脚本在本机回环地址提供单个目标文件，在独立临时目录中重组。检查输出中的 transferred、requests 和 verified。若签名、压缩参数或依赖有变化，重新记录首次切换和后续版本的差别。仍须按[正式发布手册](sherlock-formal-release-runbook.md)核验公开源、证书、安装和回滚资料。保持现有通道、历史缓存、校验失败回退全量的行为。

## 维护

- macOS 先规范 ZIP 时间戳，将频繁变化的文件排到后面，避免前方文件大小变化连带改写后续目录偏移。对大脚本、部分原生组件和签名清单按内容分段压缩，保持标准 DEFLATE，保留所有签名和 AppleDouble。最后生成 blockmap 与哈希。
- Windows 和 Linux 仅在打包副本里对齐大段内嵌资源。通过语法树定位独立声明，在行首补空格，保持字符串内容和行数。Windows 针对这三个脚本单独设置 LZMA2 分块，其他文件保留原有压缩策略。升级 app-builder-lib 时检查补丁并重测完整 EXE。
- 本机插件使用 build/sherlock-plugin-lock.yaml 冻结解析。主动更新依赖时在非 portable 环境运行下列命令，检查锁文件差异，确认后连同对应插件变更提交。Windows 和 Linux 的 portable 构建继续使用版本化输入自带的锁文件。

```bash
npm run prepare:bundled-plugin-profile -- --refresh-lock
cp build/sherlock-plugin-profile/pnpm-lock.yaml build/sherlock-plugin-lock.yaml
git diff -- build/sherlock-plugin-lock.yaml
npm run prepare:bundled-plugin-profile
```

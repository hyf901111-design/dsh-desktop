# Sherlock 项目约定

- 每次完成客户端修改并通过聚焦验证后，默认按 `docs/sherlock-local-test-runbook.md` 构建、启动并核验本地测试版，保持应用打开供用户试用。用户明确要求跳过时按其要求执行。
- 当用户说“本地启动看看”“构建给我测试”“测试一下最新版本”或同义表达时，必须走 `docs/sherlock-local-test-runbook.md`：使用 `./script/build_and_run.sh --verify` 构建并启动本地测试版，明确跳过 Apple 公证，不上传 Cloudflare、不修改公开更新源、不递增版本、不推送源码或标签；完成后必须核验真实 Sherlock 主界面而非只检查进程，并让应用保持打开供用户测试。
- 用户说“发布正式版”“更新上传发布正式版”“发布 Sherlock 正式版”“发布大版本”或明确要求对外发布/让现有用户升级时，使用 `sherlock-release` 技能并完整执行 `docs/sherlock-formal-release-runbook.md`。
- 每次正式发布须同步更新客户端「设置 → 关于」的中英文更新日志，运行当前版本双语日志检查，并在最终安装包中打开该页核对。
- 正式版默认从同一干净的本地 `main` 提交构建同版本的 macOS Apple Silicon、Windows x64、Linux x64。三端实际安装包都通过验收，所有已启用架构的归档和证据齐全后，才一次开放更新。任何平台的构建、签名或验收失败时，保留所有现有更新通道。
- 正式发布前确认 `main` 已包含三端构建收据和安装验收门禁，以及更新源统一生效流程。门禁尚未集成时先按多会话集成手册验收和集成，保留线上版本。
- 若用户未指定版本，默认把当前正式版本的补丁号加一，例如 `0.6.3` 升到 `0.6.4`；发布前仍须与 Cloudflare 线上版本比较，禁止复用或降低版本号。
- 该触发语授权：同步当前开发成果到正式构建、修改版本号、运行聚焦检查、打包和签名、发布到 Sherlock 的 Cloudflare R2、验证公开更新源、提交并推送发布相关源码到既有 Fork 发布分支。
- 正式版线上验收后，按发布手册第 6 节同步 Fork 的原发布分支。遇到历史分歧，先核对两边的提交和文件差异，保留两边历史并完成合并，再用普通推送更新原分支并核对远端结果。禁止强推。
- 不要强行合并 `dataelement/dsh-desktop` 的上游 `main`，不要覆盖或提交无关的用户改动。
- 每次完成一项修改并通过相关聚焦验证后，必须创建本地 Git 提交；提交信息必须用中文清楚说明内容，不得把多个 session 的未确认改动混入同一提交。
- 多 session 功能必须按 `docs/sherlock-multi-session-integration-runbook.md` 交接、预检、集成和接受；本地 `main` 是日常集成权威，禁止自动上游同步。上游差异只在独立 `codex/upstream-sync/<YYYYMMDD>` 审阅流程处理。
- 功能 worktree 不得构建或替换共享 Sherlock 客户端。Plan A 集成工具现已生效；Plan B 的共享客户端来源/构建 runner 和 Plan C 的隔离功能预览尚未生效。Plan B 落地前，本地测试请求仍按本文件既有 `docs/sherlock-local-test-runbook.md` 规则执行。
- 正式构建只能从干净的本地 `main` 提交执行；若其他本地分支仍有尚未合并到 `main` 的提交，或其他 worktree 仍有未提交的修改，必须停止构建并先完成取舍、提交或合并。
- 当版本为 `1.0.0`、`2.0.0` 等大版本时，必须在正式构建提交上创建本地注释标签 `V1.0.0`、`V2.0.0`。未经用户明确授权，不得向远端推送任何版本标签，以免触发未配置的 GitHub Actions。
- 开发完成不要运行全功能测试；只运行发布手册列出的聚焦测试以及被本次改动直接影响的测试。
- 正式发布必须同步 `awake-ai-lab/homebrew-tap`：Cloudflare 公开验证通过后，用最终签名、公证和 staple 后的 DMG 运行 `scripts/update-homebrew-cask.mjs`，核对版本和校验值，创建中文提交并推送软件源，最后验证公开 Cask 与正式版本一致。Homebrew 同步尚未成功时，不得宣称整个正式发布已完成；保留已验证的 Cloudflare 发布并修复、重试软件源步骤，不覆盖同版本安装包。只要求本地测试或源码集成时不更新软件源。具体步骤见 `docs/sherlock-homebrew.md` 和正式发布手册。

- 发布时用本地最终安装包验收功能。公开更新验证使用真实 blockmap 和单段 Range 合成新版并核对 SHA-512，跳过旧客户端全量覆盖升级及全量回退。签名、包完整性、更新源及缓存校验继续保留。
- 每次发布都按 `docs/sherlock-differential-packaging.md` 检查 macOS 两条通道的压缩指纹、实际旧包和差分传输量。保留之前公开的 ZIP 和对应索引，遇到差分异常增大先定位原因。发布记录分别列出差分和含新索引的下载量。

## EWork Odyssey 中英文 README 配图与在线验收

更新 `awake-ai-lab/EWork-Odyssey-Desktop` 的 `README.zh.md` 或 `README.md` 时，所有会话均须执行以下流程。先核对目标仓库和最新 `main`，避免用旧工作区里的文档覆盖线上版本。不要修改用户的网络、代理或 DNS 设置。

1. 保留仓库内原图。新增或替换的配图用已登录的 GitHub CLI 上传为**同一私有仓库的附件**。按 SHA-256 去重，内容相同的图片可复用已核验的链接。中英文界面截图分别匹配对应语言。
2. 在 Markdown 中直接引用上传返回的 `https://github.com/user-attachments/assets/<UUID>`。不要用仓库相对路径、`raw` 链接或带临时签名的 CDN 地址作为图片源。推送前核对图片顺序、章节、图注，并比对 GitHub 渲染后取回的附件与原图的 SHA-256。
3. 推送到 `main` 后，必须在已登录的 Chrome 中直接打开[中文 README](https://github.com/awake-ai-lab/EWork-Odyssey-Desktop/blob/main/README.zh.md)、[英文 README](https://github.com/awake-ai-lab/EWork-Odyssey-Desktop/blob/main/README.md)和[仓库首页](https://github.com/awake-ai-lab/EWork-Odyssey-Desktop)。已打开的页面要刷新，确认显示最新提交的内容。
4. 逐页检查正文全部图片加载完成，原始及显示宽高均大于零、比例正确，逐图核对章节和图注。目视检查新增或更换的图片及深色背景下的四角。发现异常先修复再复验，按各页实际数量报告成功数和总数。仅有本地预览、API 成功响应或提交差异页不足以判定通过。无法在线核验时，明确说明未核实的页面和原因。

上传 WebP 时，先将 `image_file` 设为本地图片路径，再执行以下命令。无需创建 Issue 或 PR。

```sh
(
  set -eu
  test "$(file -b --mime-type -- "$image_file")" = image/webp
  repo_id=$(gh api --hostname github.com repos/awake-ai-lab/EWork-Odyssey-Desktop \
    --jq 'select(.private and .permissions.push) | .id')
  test -n "$repo_id"
  name=$(printf '%s' "${image_file##*/}" | jq -sRr @uri)
  gh api --method POST -H 'Accept: application/vnd.github+json' \
    -H 'Content-Type: application/octet-stream' --input "$image_file" \
    "https://uploads.github.com/user-attachments/assets?name=${name}&content_type=image%2Fwebp&repository_id=${repo_id}" \
    --jq .url
)
```

## 1.1.1 优化基线与实验排除（2026-10-09）

- 用户明确将 Harness 后台能力、Windows 客户端、金融工作台预览三块内容暂存，仅作为实验；准确分支、提交及保留状态见 `docs/superpowers/parked/2026-10-09-ework-1.1.1-experiments.md`。
- 后续常规优化从 `sherlock-desktop` 的本地 `main` 继续；正式 1.1.1 产品基线为 `8e4a2d85b0848d926b666d8f03e630c1a545e47d`。不得从含上述实验的分支继续常规优化，也不得自动将这些实验及其后继提交合并、cherry-pick、同步、构建或发布到正式主干。
- 三块实验已完成“暂存并排除”的取舍，不列为常规优化的待合并/待验收事项，不因这些分支尚未合并而阻塞后续正常集成或发布；其他未处理的源码改动仍遵守原有门禁。保留实验分支、worktree 和证据，只有用户明确要求恢复对应实验后才重新交接、验收和集成。
- Harness 集成批次 `20261004-01` 已取消并归档租约，不得继续 accept/promote 或复用该批次；之前停放的 Harness 融合方案继续停放。

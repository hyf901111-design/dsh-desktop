# Sherlock 正式版升级发布手册

## 触发与默认行为

用户说“发布正式版”“更新上传发布正式版”“发布 Sherlock 正式版”“发布大版本”，或明确要求对外发布、让现有用户升级时，按本手册从同一个本地 `main` 提交构建同版本的 macOS Apple Silicon、Windows x64、Linux x64。若 Linux ARM64 已开放更新，后续版本也必须包含 ARM64。三端安装包验收通过后一起开放更新；任何一端未就绪都保留现有版本。用户只要求本地测试时，走 `docs/sherlock-local-test-runbook.md`。

正式发布若未指定版本，比较 `package.json` 与所有已启用的公开更新源，将最高正式版本的补丁号加一。Cloudflare 是正式更新主通道，GitHub Fork 是源码备份通道。首发待启用的平台更新清单返回 404。

每次正式发布也包含 `awake-ai-lab/homebrew-tap` 的版本同步、中文提交、推送和公开核验。此步骤在 Cloudflare 公开验证成功后执行，软件源尚未同步成功时不得宣称整次正式发布完成。用户只要求源码合并或本地测试时不触发此发布步骤。

## 不可破坏的发布约束

1. 新版本必须高于线上版本，禁止覆盖已发布版本目录。
2. macOS 必须同时生成两条通道：`legacy-bridge` ZIP 供已安装 0.6.3 的用户升级，Apple 公证的 DMG/ZIP 供新安装和后续正式更新。禁止用 Developer ID 直接覆盖旧更新源，否则 0.6.3 会拒绝签名变化。
3. 兼容桥外层签名必须使用 `Sherlock Desktop Update Signing`，指纹 `8B8FCCFB659D94D5C9A9CE2B735EB0FAE457CC7B`；其外层 Info.plist 与指定要求都必须为 `io.dsh.desktop`，内嵌的已公证正式 App 才是 `com.evanarts.sherlock`。
4. 公证通道必须使用 `Developer ID Application: yafeng he (FAV8TLDK73)`，指纹 `DDFBC7F4DA5EC49721E454BB06329C6D1E8A7B9F`，并通过 Apple notarization、stapling 和 Gatekeeper 检查。
5. 旧自签名身份备份位于 `/Users/heyafeng/Documents/Sherlock Release Backup/Sherlock-Desktop-Update-Signing-8B8FCCFB.p12`；密码存于 macOS 钥匙串，service 为 `Sherlock Update Signing P12 Backup Password`，account 为 `Sherlock Release Backup`。
6. 优先上传差分，先验证并开放三端客户端更新，再补传新装 DMG。按第 4.1 节切换。生效记录只允许引用可用文件，保留旧包缓存、完整下载回退和上一版 DMG。
7. 不丢弃、覆盖或顺手提交用户的无关改动；禁止 `git add -A`、强推和直接推送上游 `origin/main`。正式构建必须从干净的本地 `main` 提交执行，且不得遗漏其他本地分支中准备发布的提交。
8. 三端验收绑定同一版本与提交。Windows 必须通过真实可信的 Authenticode 验签。Linux 归档包含对应架构的 AppImage 和更新清单。
9. 两个 generic 更新通道及手工嵌入的 `app-update.yml` 必须设置 `useMultipleRangeRequest: false`，以单段 Range 传输差分数据，避免 CDN 多段响应格式差异导致全量回退。保留 updater 的旧包缓存和 SHA-512 校验；没有缓存、旧 blockmap 不可用或差分校验失败时，仍由更新器安全回退全量下载。此客户端配置只对安装了该配置的新客户端生效，不能追溯修改已发布客户端。
10. 已安装 0.6.3 的用户长期走旧证书兼容 feed；新下载用户走 Developer ID 公证 feed。每次发布都必须维护两套签名 ZIP，除非未来另行实现并真实验证签名迁移安装器。
11. R2 采用滚动版本保留：新版本全部公开验证成功后，只删除 `releases/v*` 中版本号最早的一个目录。禁止删除 `latest/`、`notarized/latest/`、`download/`、当前版本或一次删除多个旧版本；发布或公开验证失败时禁止清理旧版本。

macOS 稳定下载地址为 `https://updates.evanarts.com/download/EWork-Odyssey-mac-arm64.dmg`，旧下载地址继续可用。下载 Worker 从同一生效记录找到不可变的正式 DMG。首发之前读取原有 DMG 和更新清单。每次发布检查 HEAD、Range/206、文件名和 no-store 缓存策略。 验证更新清单时，同时请求原地址及 electron-updater 实际使用的带 `?noCache=…` 地址，两者应返回相同状态、版本和 Worker 路由标记。两个稳定 DMG 地址的带参数请求也应返回同一安装包。

Windows 和 Linux 的统一下载页为 [EWork Odyssey 下载](https://updates.evanarts.com/download/ework-odyssey)。Linux x64 和 ARM64 各自的 AppImage 固定入口跟随桌面版本生效记录。Windows x64 固定入口跟随已启用的稳定通道，开发预览期间跟随已发布的 Windows 预览清单。固定入口沿用 `no-store` 和单段 Range，呈现 `ework-odyssey-` 文件名。历史版本文档里的下载地址仍指向相应版本归档。发布后核对统一页、固定入口的文件名和版本，并比较新旧入口的安装包校验值。

## 升级验证范围（用户要求，2026-09-07）

使用本地最终安装包完成新版本功能验收。一次只启动一个隔离验收客户端，退出并确认进程结束后再启动下一个。不要关闭用户日常客户端或其他任务的实例。迁移和数据隔离采用先后启动验证。公开更新阶段只做差分、签名、包完整性、更新源、Range、缓存和合成文件 SHA-512 检查。差分不可用时记录真实结果。

## 1. 发布前检查

在 `/Users/heyafeng/Documents/ChatGPT/sherlock-desktop` 的干净本地 `main` 中：

```bash
git status --short --branch
git diff --check
npm run git:formal:verify
security find-identity -v -p codesigning
xcrun notarytool history \
  --key /Users/heyafeng/Downloads/AuthKey_KSJ7725349.p8 \
  --key-id KSJ7725349 \
  --issuer 840d0b5c-4924-4f62-8a86-6201e832a4d6
curl -fsS https://updates.evanarts.com/latest/latest-mac.yml
curl -fsS https://updates.evanarts.com/notarized/latest/latest-mac.yml
for feed in latest.yml latest-linux.yml latest-linux-arm64.yml; do
  curl -sS -A 'EWork Release Check' -w '\nHTTP %{http_code}\n' "https://updates.evanarts.com/latest/$feed"
done
```

- 记录工作区已有改动并区分当前开发成果与无关文件；打包使用用户确认的当前开发成果，但只提交发布相关文件。
- 确认 Linux 客户端及打包源码已通过项目集成流程进入 `main`，正式提交应包含 `package:linux:x64`。三端发版脚本会在缺少平台打包入口时停止。
- 确认两张钥匙串身份名称和指纹均匹配，并验证 App Store Connect API key 可访问公证历史。旧兼容身份缺失时先从加密 P12 恢复，不能生成新证书代替。恢复密码必须捕获到进程变量，禁止输出到日志：

```bash
sherlock_signing_keychain="$(security default-keychain -d user | tr -d '\"')"
sherlock_p12_password="$(security find-generic-password \
  -a 'Sherlock Release Backup' \
  -s 'Sherlock Update Signing P12 Backup Password' \
  -w)"
security import \
  '/Users/heyafeng/Documents/Sherlock Release Backup/Sherlock-Desktop-Update-Signing-8B8FCCFB.p12' \
  -k "$sherlock_signing_keychain" \
  -P "$sherlock_p12_password" \
  -T /usr/bin/codesign \
  -T /usr/bin/productbuild
unset sherlock_p12_password
```

若导入后身份仍未被识别为有效代码签名身份，停止发布并修复证书信任；不能切换到另一张证书。

- 保存当前生效记录和已验证的旧版安装包、blockmap 供差分及回滚。在正式打包覆盖 `dist` 前执行：

```bash
sherlock_release_tmp="$(mktemp -d /tmp/sherlock-formal-release.XXXXXX)"
./node_modules/.bin/wrangler r2 object get \
  sherlock-releases/channels/desktop-stable.json \
  --remote \
  --file "$sherlock_release_tmp/previous-desktop-stable.json"
```

首发时 Wrangler 会返回 `The specified key does not exist`。记录该状态以便回滚。若因鉴权或连接失败而无法读取，先恢复访问并重新备份。

## 2. 版本与聚焦验证

准备版本时，同时更新 `src/preload/about-info.ts` 中当前版本的中英文「关于」日志，两种语言均须包含与本次发布说明对应的条目和发布日期。换版本号后运行下面的日志检查，并用最终安装包打开「设置 → 关于」，核对当前版本及中英文条目实际显示。

以下以 `0.6.4` 为例，实际使用计算出的版本：

```bash
npm version 0.6.4 --no-git-tag-version

npm test -- test/update-release-notes.test.ts -t "ships the current package version"

npm test -- test/macos-dual-release-archive.test.ts test/macos-release-preflight.test.js

npm test -- \
  test/app-identity.test.ts \
  test/update.test.ts \
  test/update-manager.test.ts \
  test/sidebar-update-control.test.ts \
  test/cloudflare-release.test.ts \
  test/release.test.ts \
  test/macos-self-signed-update.test.ts \
  test/macos-package-runtime.test.ts \
  test/brand-migration.test.ts

npm run typecheck
npm run build
```

聚焦验证通过后，先只暂存本次正式版本相关文件并创建中文本地提交，例如：

```bash
git commit -m "发布：准备 Sherlock 0.6.4 正式版"
```

若版本是 `1.0.0`、`2.0.0` 等大版本，还必须在该提交上创建本地注释标签：

```bash
git tag -a V1.0.0 -m "Sherlock V1.0.0"
```

再次执行 `npm run git:formal:verify`，确认当前是干净的 `main`，其他 worktree 没有未提交修改，也没有其他本地分支包含尚未合并的提交。未经用户明确授权，不得把版本标签推送到远端。

增加本次源码改动直接涉及的测试，但不运行全功能测试。任何失败都应先定位修复并重跑相关检查，不能带失败继续发布。

## 3. 正式打包与签名验证

每次正式发布都执行[macOS 归档稳定性检查](sherlock-differential-packaging.md#macos-归档稳定性)。标准和兼容 ZIP 必须使用输出指纹匹配的压缩器。在覆盖本地 `dist-release` 前，按公开清单中的实际文件名、大小和 SHA-512 保存上一版 ZIP 及配套 blockmap。若存在多个压缩修订，分别保留。`SHERLOCK_MAC_ZIP_NODE` 可指定压缩用的 Node 绝对路径。

```bash
./script/build_and_run.sh --formal

bridge_check="$(mktemp -d /tmp/sherlock-bridge-check.XXXXXX)"
ditto -x -k dist-legacy/sherlock-mac-arm64-legacy.zip "$bridge_check"
/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' \
  "$bridge_check/Sherlock.app/Contents/Info.plist"
codesign --verify --deep --strict --verbose=2 "$bridge_check/Sherlock.app"
codesign --verify --strict \
  -R='identifier "io.dsh.desktop" and certificate root = H"8b8fccfb659d94d5c9a9ce2b735eb0fae457cc7b"' \
  "$bridge_check/Sherlock.app"
/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' \
  "$bridge_check/Sherlock.app/Contents/Resources/Sherlock.app/Contents/Info.plist"
xcrun stapler validate \
  "$bridge_check/Sherlock.app/Contents/Resources/Sherlock.app"
test -x \
  "$bridge_check/Sherlock.app/Contents/Frameworks/Squirrel.framework/Versions/A/Resources/ShipIt"
test -d "$bridge_check/Sherlock.app/Contents/Frameworks/Mantle.framework"
test -d "$bridge_check/Sherlock.app/Contents/Frameworks/ReactiveObjC.framework"

/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' \
  dist-notarized/mac-arm64/Sherlock.app/Contents/Info.plist
codesign --verify --deep --strict --verbose=2 dist-notarized/mac-arm64/Sherlock.app
xcrun stapler validate dist-notarized/mac-arm64/Sherlock.app
xcrun stapler validate dist-notarized/sherlock-mac-arm64.dmg
spctl --assess --type execute --verbose=2 dist-notarized/mac-arm64/Sherlock.app
spctl --assess --type open --context context:primary-signature --verbose=2 \
  dist-notarized/sherlock-mac-arm64.dmg
hdiutil verify dist-notarized/sherlock-mac-arm64.dmg
```

必须确认：兼容桥外层 Info.plist 是 `io.dsh.desktop` 并满足 0.6.3 的旧指定要求，内嵌 App 与公证 App 的 Info.plist 是 `com.evanarts.sherlock`；兼容桥含可执行 ShipIt 及 Squirrel/Mantle/ReactiveObjC；公证 App/DMG 均通过 Apple 验证；`dist-release` 同时包含旧桥 ZIP、公证 ZIP/DMG、两个 `latest-mac.yml`。`--formal` 只能用临时 `--sherlock-user-data-dir` 打开公证版，不能提前迁移用户真实数据。

## 4. 三平台归档与 Cloudflare 提升

在每台原生构建机检出第 2 节确认的同一个 Git 提交，安装锁定依赖并确认工作区干净。由包装脚本记录源码提交、版本和刚产出文件的 SHA-512。macOS 用下面的包装命令代替第 3 节开头的 `./script/build_and_run.sh --formal`，完成构建后继续执行该节的签名检查。

从 2.0.2 起，Linux x64 与 ARM64 均须纳入正式发布。ARM64 在原生 Linux ARM64 环境安装 libcap-dev、libselinux1-dev 和通用构建依赖。两种架构分别核对 AppImage 入口、原生终端和更新清单，保留 ARM64 升级基线。

在 Linux 和 Windows 构建机将 `SHERLOCK_PLUGIN_PROFILE_SOURCE` 指向同一份已校验的便携插件源码，并设定 `SHERLOCK_PLUGIN_PROFILE_SOURCE_KIND=portable`。Linux x64 正式构建使用 `EWORK_LINUX_VOICE_UOS_SYSROOT` 构建适配 glibc 2.28 的语音助手和 Bubblewrap。用 `EWORK_LINUX_CUA_UOS_ARCHIVE` 指定在 UOS x64 上从 `cua-driver-rs-v0.67.0` 源码构建的 `.tar.gz`，将可执行文件以 `cua-driver` 文件名归档，并通过 `EWORK_LINUX_CUA_UOS_SHA256` 传入归档哈希。升级 Cua Driver 时应同时重新构建并在 glibc 2.28 的 UOS 上复测电脑控制。

Cua Driver 对应源码提交 `7ee02b7b435102e2d7f9088ac2e5208885a57b7e`。在 UOS 20 x64 上使用 GCC 8.3、Rust 1.97.1 以及 `pkg-config libx11-dev libxi-dev libxtst-dev libxext-dev libwayland-dev libxkbcommon-dev`，在上游源码的 `libs/cua-driver/rust` 目录执行：

```bash
CUA_DRIVER_GIT_SHA=7ee02b7b435102e2d7f9088ac2e5208885a57b7e \
  CARGO_PROFILE_RELEASE_LTO=false CARGO_PROFILE_RELEASE_CODEGEN_UNITS=8 \
  cargo build --locked --release --target x86_64-unknown-linux-gnu -p cua-driver --features cua-driver/portal-input
```

### Windows 签名与三端构建

在 Windows x64 构建机设置 `SHERLOCK_WINDOWS_UPDATE_PUBLISHER`，首发使用可信代码签名证书的完整 Subject。优先使用可访问硬件私钥的证书存储，设置 `SHERLOCK_WINDOWS_SIGN_CERT_SHA1` 为证书指纹。适用的文件签名身份可通过 `WIN_CSC_LINK` 和 `WIN_CSC_KEY_PASSWORD` 注入。证书私钥、PIN 和服务凭据由签名方在构建机或密钥设施内配置。GitHub 标签构建只保存验证产物，云签名服务按组织已有签名商的集成方式接入。

```powershell
Get-ChildItem Cert:\CurrentUser\My, Cert:\LocalMachine\My -CodeSigningCert |
  Select-Object Subject, Thumbprint, HasPrivateKey, NotAfter
node scripts/desktop-release-cohort.mjs --target windows-x64 --output C:\Release\windows-x64
node scripts/desktop-release-cohort.mjs --verify-windows dist
```

正式配置强制签名，并验证 NSIS 安装器和内置主程序的 Authenticode、时间戳及签名者。Windows 验收机使用系统默认信任配置，确认证书链公开可信、发布者与内嵌更新配置一致。预览包走独立打包配置，保留手动安装通知标记。在首次签名配置完成之前，正式发布在此处停止。

```bash
node scripts/desktop-release-cohort.mjs --target macos-arm64 --output /absolute/path/macos-arm64
node scripts/desktop-release-cohort.mjs --target linux-x64 --output /absolute/path/linux-x64
# Linux ARM64 已启用或在本版首发时，用 ARM64 Linux 运行：
node scripts/desktop-release-cohort.mjs --target linux-arm64 --output /absolute/path/linux-arm64
```

### Windows 开发预览与同步开放

如发行人明确选择未签名 Windows 开发预览，Windows 构建机使用 `--target windows-x64-preview`。安装并验证独立的 EWork Odyssey Dev，记录安装器和主程序的实际签名状态。将预览收据纳入同一版本和提交的验收，发布命令额外指定 `--windows-preview`。此模式仅适用于 Windows 正式更新源尚未启用时，用户从更新日志中的固定版本链接手动下载安装。macOS 与 Linux 正式更新仍在同一生效记录下开放。发行人明确要求跳过 Apple 公证时，可在 macOS 构建命令前设置 `SHERLOCK_SKIP_MACOS_NOTARIZATION=1`，两种签名、安装包验证和收据照常执行。

### 实际安装包验收

用最终归档在各自系统上安装并打开客户端。记录安装包、系统、应用版本、实际操作和结果。逐项核对本版改动，至少包括：

- 普通新对话分别选 Kimi 和另一个模型。确认两次请求都走 Harness，并以 EWork Odyssey Agent 自我介绍。
- 检查涉及磨砂效果的实际菜单和本版变更的功能板块。Linux 和 Windows 检查侧栏收起、三色按钮、系统全屏和应用图标。
- 涉及离线研究语音、电脑控制和 Next.js 本地构建预览时，按安装后的真实入口执行。在 UOS x64 上检查兼容运行时，在 Windows 上检查实际 NSIS 安装后的组件。Linux 使用 AppImage 验证两个架构的主界面与升级路径。

将各构建目录的文件与 `desktop-build-*.json` 汇总到同一发布目录。把验收记录放在该目录之外。每个 `buildReceiptSha512` 是对应收据文件的十六进制 SHA-512，例如 `shasum -a 512 desktop-build-windows-x64.json`，或 Windows 的 `(Get-FileHash desktop-build-windows-x64.json -Algorithm SHA512).Hash.ToLowerInvariant()`。验收 JSON 使用以下字段，替换示例值并填写真实证据路径或链接：

```json
{
  "schemaVersion": 1,
  "version": "1.8.5",
  "commit": "<完整 Git SHA>",
  "targets": {
    "macos-arm64": { "outcome": "passed", "buildReceiptSha512": "<SHA-512>", "evidence": "<验收报告>" },
    "windows-x64": { "outcome": "passed", "buildReceiptSha512": "<SHA-512>", "evidence": "<验收报告>" },
    "linux-x64": { "outcome": "passed", "buildReceiptSha512": "<SHA-512>", "evidence": "<验收报告>" }
  }
}
```

启用 Linux ARM64 时增加 `linux-arm64` 验收项。重新打包后更新该平台验收证据和收据哈希。

### 首发更新通道和统一生效

按 `config/sherlock-stable-download-worker.toml` 提前部署下载 Worker，可与正式发版分开执行。部署前备份当前 Worker 版本，确认两份 macOS 更新清单和现有 R2 对象字节一致。部署后确认现有 macOS 版本、更新清单和 DMG/ZIP 单段 Range 保持一致；Windows、Linux 能路由到 Worker 并返回带 `x-sherlock-release-route: r2` 的 404，直到首批正式更新生效。首发准备阶段保持生效记录和版本资源未写入。

Windows 更新源为 `/latest/latest.yml`。Linux x64 更新源为 `/latest/latest-linux.yml`，ARM64 为 `/latest/latest-linux-arm64.yml`。Windows 校验 Authenticode；Linux AppImage 通过客户端内更新，使用 HTTPS、单段 Range 和 SHA-512。从 2.0.5 起，Linux 只发布 AppImage。旧 Debian 安装用户须从下载页手动切换，清单不得包含 Debian 安装包。带手动安装通知标记的早期 Windows 预览用户首发时换装正式签名包。

变更打包布局或压缩策略后，上传前对各差分通道使用上一版已发布的真实安装包和本次最终候选包，按[三端差分打包与首次切换检查](sherlock-differential-packaging.md)进行本地分段下载和重组校验。分别记录首次切换和连续使用新布局的下载量。

首次上传 macOS 版本化对象前，先完成 `scripts/prepare-macos-dual-release.mjs`。两套 ZIP、blockmap 和更新清单均使用同一次 `dist-release` 输出，构建收据记录这批文件的 SHA-512。Apple 公证等待期间保留原始构建产物在本地。最终归档就绪后，用上一个公开版本和本次最终 blockmap 核对两套 ZIP 的预计差分传输量。若传输量异常增加，先确认上传目录与最终归档一致，再查 ZIP 时间戳和实际组件变化。

预演发布计划：

```bash
node scripts/publish-cloudflare-release.mjs \
  --bucket sherlock-releases \
  --version 1.8.5 \
  --tag v1.8.5 \
  --source-commit "$(git rev-parse HEAD)" \
  --assets "$sherlock_release_tmp/desktop-assets" \
  --prepared "$sherlock_release_tmp/prepared" \
  --acceptance "$sherlock_release_tmp/acceptance.json" \
  --dry-run > "$sherlock_release_tmp/cloudflare-upload-plan.json"
cat "$sherlock_release_tmp/cloudflare-upload-plan.json"
```

确认完整计划先列出 `immutable`，最后仅有一项 `activation`。保留完整预演计划供后续清理。正式执行采用第 4.1 节的分阶段命令。脚本在写入 R2 前验证两套 macOS ZIP 的时间戳，重新生成 blockmap 并核对实际待上传的 blockmap，再从各自公开更新源读取上一版索引，输出预计传输字节、整包大小、复用字节和差分比例。时间戳未归一化、blockmap 缺失或不匹配、没有可复用区块时停止上传。

### 4.1 优先上传差分并先开放客户端更新

从 2.1.3 之后的发布开始，先用上一版已验收归档生成上传差分。临时上传 Worker 从 R2 读取同通道、同名旧包片段，与新字节合并为分片。每片按本地新包的 SHA-256 验证，旧包不可用或片段不一致时补传该片。目标 ZIP、AppImage 和 EXE 必须能提供完整 GET 和任意单段 Range，保证老客户端没有缓存时也能更新。独立索引随包发布，Linux 索引内嵌。单独上传索引不能切换。

先保存上一版桌面生效记录、Windows 签名清单和已核验的完整归档。将 `SHERLOCK_DELTA_BASE` 设为上一版的绝对路径 `<旧版本>/archive`，其上一级有 `acceptance.json`。新产物使用相同归档目录结构时可自动发现旧版，仍应核对实际选择的版本。记录上传正文、复用量和用户差分下载量，三者口径不同。

首次使用前核对下载 Worker。两个稳定 DMG 地址均须返回相同的版本、字节数、摘要以及 `x-sherlock-dmg-version` 和 `x-sherlock-desktop-version`。缺少支持时先核对线上 Worker 版本、路由和 R2 绑定，按已验收的 `config/sherlock-stable-download-worker.toml` 更新下载 Worker，复验原有更新源、HEAD、完整回退与 Range。无法确认时保留原有通道，使用先验证全部文件的一次性发布流程。

1. 同一提交完成构建、安装验收、签名和完整预演。保留上述所有发布参数，去掉 `--dry-run`，加 `--stage-updates`。Windows Dev 预览另用 `scripts/publish-windows-preview-release.mjs` 的原参数加 `--stage`，暂不传 `--publish`。此时客户端仍看到上一版。
2. 从固定版本路径按第 5 节完成各通道公开差分、索引、签名、SHA-512、缓存和 Range 验证，核对 Windows 预览签名清单与两项已上传文件。确认旧更新源未变。桌面发布命令把阶段参数换为 `--activate-updates`，预览命令把 `--stage` 换为 `--publish`。验证五条更新源。临时记录 `desktop-updates-only.json` 的标准 Mac 清单只列 ZIP。两个新装下载地址仍提供已核验的旧 DMG，其他平台客户端和下载入口已更新。
3. 用同一份本地构建和参数改为 `--finish-dmg`，上传 DMG。仅在先前的临时更新清单仍逐字匹配且固定文件都已验证时，才把下载入口切换到新 DMG 并恢复完整清单。核对第 5 节所有公开链接，之后才允许推进 Homebrew 和清理历史文件。

上传中断时，暂存阶段加 `--resume` 复用已校验文件。DMG 阶段可以用同一份已验收归档重试 `--finish-dmg`。临时阶段保留旧 DMG、旧索引和回滚记录。若切换中断，先对照实际桌面与预览清单，按第 5 节恢复受影响的生效记录，重新核验各通道。禁止覆盖已发布文件或复用已被用户取得的版本号。

## 5. 公开更新源验证

分别获取两个 macOS、Windows 和本次发布所覆盖的每个 Linux 架构更新源，确认版本完全相同、无缓存或需要重新验证，以及每项安装包大小和 SHA-512 与发布归档一致。针对 Windows NSIS、每个 Linux 架构的 AppImage 验证 HEAD、单段 `Range: bytes=0-0` 返回 206 和不可变缓存。检查两个架构的更新清单各自只包含一个匹配的 AppImage。已有前版 Windows/AppImage 基线时执行对应差分校验；首发时记录基线缺失。

```bash
curl -fsS https://updates.evanarts.com/latest/latest-mac.yml \
  | grep -F 'version: 0.6.4'
curl -fsS https://updates.evanarts.com/notarized/latest/latest-mac.yml \
  | grep -F 'version: 0.6.4'
curl -fsSI https://updates.evanarts.com/latest/latest-mac.yml \
  | grep -Eiq '^cache-control:.*no-cache'
curl -fsS --range 0-0 -o /dev/null \
  https://updates.evanarts.com/releases/v0.6.4/sherlock-mac-arm64-legacy.zip
curl -fsS --range 0-0 -o /dev/null \
  https://updates.evanarts.com/releases/v0.6.4/sherlock-mac-arm64.zip
curl -fsSI \
  https://updates.evanarts.com/releases/v0.6.4/sherlock-mac-arm64.zip \
  | grep -Eiq '^cache-control:.*immutable'
```

先独立验证默认目录迁移恢复逻辑；目标目录可预先存在但不能覆盖其中的新值：

```bash
migration_root="$sherlock_release_tmp/migration-app-data"
mkdir -p "$migration_root/dsh-desktop/harness" \
  "$migration_root/sherlock-desktop/harness"
printf 'legacy-sentinel' > \
  "$migration_root/dsh-desktop/harness/legacy-sentinel.txt"
printf 'new-settings' > \
  "$migration_root/sherlock-desktop/harness/settings.yaml"
open -na dist-legacy/mac-arm64/Sherlock.app --args \
  "--sherlock-app-data-dir=$migration_root"
# 启动完成后确认 legacy-sentinel 已复制、new-settings 未被覆盖、迁移 marker 已生成。
```

使用上一版已验证 ZIP 与本次构建的新 ZIP 进行真实公开差分校验（示例为 0.8.4 → 0.8.5）：

```bash
node scripts/verify-release-differential.mjs \
  --from 0.8.4 --to 0.8.5 \
  --old-file /path/to/verified-0.8.4.zip \
  --new-file dist-release/sherlock-mac-arm64.zip \
  --output "$sherlock_release_tmp/differential-0.8.5.zip"
```

脚本从公开版本目录获取新旧 blockmap，调用实际 electron-updater 差分下载器，只允许单段 Range/206；复用旧包数据后验证合成 ZIP 与签名构建产物的 SHA-512 完全一致。报告实际传输量、复用量及请求数。若无可复用数据或校验失败，停止并报告，不发起全量回退。兼容通道可额外指定 `--channel legacy`，使用对应旧桥 ZIP 和新桥 ZIP；不再运行旧客户端全量升级。

当旧版清单引用 `-r1.zip` 时，用修订版归档和 `--from-revision r1` 验证，同时为持有初版缓存的用户用原始归档再跑一次。每次使用不同的输出路径。核对两种下载量、SHA-512 和最终签名。版本化的归档和索引只能新增，严禁改写已发布 URL 的内容。

DSH 共存必须使用两个不同哨兵：DSH Desktop 保持 `dsh-desktop`，Sherlock 保持 `sherlock-desktop`，两个进程同时存在且互不改写对方哨兵。

从公开稳定地址重新下载 DMG 后执行固定 Gatekeeper 验证：

```bash
public_dmg="$sherlock_release_tmp/public-sherlock-0.6.4.dmg"
curl -fL https://updates.evanarts.com/download/EWork-Odyssey-mac-arm64.dmg \
  -o "$public_dmg"
xattr -w com.apple.quarantine '0081;00000000;Safari;' "$public_dmg"
xcrun stapler validate "$public_dmg"
spctl --assess --type open --context context:primary-signature --verbose=2 "$public_dmg"
mount_output="$(hdiutil attach -nobrowse "$public_dmg")"
mount_point="$(printf '%s\n' "$mount_output" | awk '/\/Volumes\// { sub(/^.*\/Volumes\//, "/Volumes/"); print; exit }')"
/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' \
  "$mount_point/Sherlock.app/Contents/Info.plist"
/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' \
  "$mount_point/Sherlock.app/Contents/Info.plist" | grep -Fx '0.6.4'
xcrun stapler validate "$mount_point/Sherlock.app"
spctl --assess --type execute --verbose=2 "$mount_point/Sherlock.app"
open -na "$mount_point/Sherlock.app" --args \
  "--sherlock-user-data-dir=$sherlock_release_tmp/public-smoke-user-data"
# 等到真实窗口可用且进程稳定后，再执行 detach。
hdiutil detach "$mount_point"
```

每次发布均不执行全量升级验证，也不把差分合成成功表述为已经完成真实客户端安装重启。差分或公开资源校验失败应调查原因；本版本资源损坏或元数据错误时回滚公开入口。

macOS 客户端在下载完成后还会由系统安装器解压更新 ZIP 并验证应用签名。客户端报告「校验并解压」失败时，先比对已缓存 ZIP 的 SHA-512，再读客户端提示和系统安装器日志。若出现 `No space left on device`，在安装器缓存所在卷腾出足够空间后，用同一已校验更新包重试。验收记录分别写明归档校验、解压和重启结果。

发布生效后如发现公开元数据或资源有误，恢复上一份生效记录。若这是首次启用，删除本次新建的生效记录，Worker 自动回到原 macOS 更新源。核对所有已启用通道和稳定下载都恢复到旧版本，原先未启用的 Windows、Linux 通道恢复 404。保留版本化资源。

```bash
# 已有上一份生效记录时恢复原始字节
./node_modules/.bin/wrangler r2 object put \
  sherlock-releases/channels/desktop-stable.json \
  --remote \
  --file "$sherlock_release_tmp/previous-desktop-stable.json" \
  --content-type application/json \
  --cache-control 'no-store, no-cache, max-age=0, must-revalidate'

# 上一个步骤明确记录该 key 原先不存在时，改执行
./node_modules/.bin/wrangler r2 object delete \
  sherlock-releases/channels/desktop-stable.json --remote
```

全部适用的公开元数据、不可变资源、差分更新、签名及包完整性检查均成功后，先完成下节 5.1 的 Homebrew 软件源同步，再执行滚动清理。先预演，确认 `deletedVersion` 是服务器中仍有可清理对象的最早版本，并核对 `deleteKeys` 只包含同一个 `releases/v<deletedVersion>/` 下的可清理对象。核对后执行正式清理。

```bash
npm run release:cloudflare:prune-oldest -- \
  --bucket sherlock-releases \
  --version 0.6.4 \
  --plan "$sherlock_release_tmp/cloudflare-upload-plan.json" \
  --inventory config/sherlock-r2-release-inventory.json \
  --dry-run

npm run release:cloudflare:prune-oldest -- \
  --bucket sherlock-releases \
  --version 0.6.4 \
  --plan "$sherlock_release_tmp/cloudflare-upload-plan.json" \
  --inventory config/sherlock-r2-release-inventory.json
```

清理脚本只接受上传预演中标记为 `immutable` 且严格属于当前版本的 key；它逐个精确删除该版本的可清理对象，并且仅在全部删除成功后更新仓库内的版本清单。保留标准与兼容通道的 ZIP、同版本各修订版 ZIP 及其全部 `.zip.blockmap` 索引，同时保留 Windows 的 `.exe.blockmap`。原公开地址和清单条目保持不变，供持有不同缓存的客户端使用。后续清理会跳过只剩这些归档和索引的版本。清理后核对删除对象返回 404，保留归档和索引返回 200。若预演版本不符合预期、清单缺失或删除失败，停止清理并保留现场，不能改用模糊前缀或批量删除补救。

## 5.1. Homebrew 软件源同步

只有本次 Cloudflare 正式发布的全部适用公开验证通过后，才按 `docs/sherlock-homebrew.md` 同步 `awake-ai-lab/homebrew-tap`。使用最终签名、公证并 staple 后的 DMG：

```bash
node scripts/update-homebrew-cask.mjs \
  --version 0.6.4 \
  --dmg dist-release/sherlock-mac-arm64.dmg \
  --tap "$(brew --repository awake-ai-lab/tap)"
```

将示例版本替换为真实发布版本。工具核对正式 feed 的版本、固定 DMG URL、SHA-512、大小以及远端 HEAD，拒绝降级和同版本换包。通过后审查 Cask，运行 Homebrew 的解析/风格检查，创建中文提交并推送独立 Tap；再从公开仓库及 `brew info` 核验版本。Cask 维护 `auto_updates true`，保留客户端内更新；显式使用 `brew upgrade --cask ework-odyssey` 升级。不得使用可变下载别名和 `sha256 :no_check`。

Tap 更新失败时保留已经验证的 Cloudflare 发布，修复软件源步骤后重试；不得重新覆盖同版本 R2 对象。Cloudflare 回滚后禁止继续推进 Tap；若已推进则回退 Cask 提交并核验。滚动清理不得删除 Tap 当前版本所指向的安装包。

## 6. 源码同步

线上验证成功后，提交发布清单等本次发布产生的受跟踪改动，使用中文提交信息。记录该发布提交，并同步既有 Fork 的原发布分支 `codex/sherlock-cloudflare-updates`。在同一个 Bash 会话中执行以下命令。先读取远端提交并查看双方提交和文件差异。

```bash
set -euo pipefail
release_fork=https://github.com/hyf901111-design/dsh-desktop.git
release_ref=refs/heads/codex/sherlock-cloudflare-updates
release_commit=$(git rev-parse HEAD)
git fetch --no-tags "$release_fork" "$release_ref"
remote_release=$(git rev-parse FETCH_HEAD)
git rev-list --left-right --count "${remote_release}...${release_commit}"
git log --left-right --cherry-mark --oneline "${remote_release}...${release_commit}"
git diff --stat "$remote_release" "$release_commit"
```

### 6.1. 核对并合并历史分歧

- 原发布分支的提交是本次发布提交的祖先时，令 `publish_commit=$release_commit`，直接进入第 6.2 节。如果远端已包含本次发布提交，先核对远端内容和版本，再判断是否已同步。远端已有更高版本时，保留该版本。
- 两边存在独有提交时，核对提交内容和文件快照，区分历史改写产生的等价提交与真实改动。如果原分支末端的文件树与本次发布历史中的某个祖先完全相同，用该等价祖先作为合并基准。下面的命令会验证合并结果与已验收的发布快照完全一致，再创建含两个父提交的合并提交。

```bash
: "${equivalent_commit:?先将 equivalent_commit 设为已核对的等价祖先提交}"
git merge-base --is-ancestor "$equivalent_commit" "$release_commit"
test "$(git rev-parse "$remote_release^{tree}")" = "$(git rev-parse "$equivalent_commit^{tree}")"
merged_tree=$(git merge-tree --write-tree --merge-base="$equivalent_commit" "$remote_release" "$release_commit")
test "$merged_tree" = "$(git rev-parse "$release_commit^{tree}")"
publish_commit=$(git commit-tree "$merged_tree" -p "$remote_release" -p "$release_commit" \
  -m '发布：合并原发布分支并同步已验收版本')
```

1.9.6 使用了这条路径。原分支的 `b7dd1bd35` 与 1.9.6 历史中的 `c8a81dd57` 文件树一致。合并提交 `51a122313` 保留了 `b7dd1bd35` 和发布提交 `0d00350ab`，文件树与已验收的 1.9.6 完全一致。

如果原分支有实际独有改动，以它的远端提交为起点，在隔离 worktree 中合并本次发布提交，逐项解决冲突并核对合并结果。对受影响的路径运行聚焦检查，确认最终内容与线上验收证据相符。合并提交的哈希用于 `publish_commit`。如果冲突涉及已发布二进制或已部署服务对应的源码，依据已验收内容核对差异，保留两边历史。无法确认安全结果时，保留线上版本和现场，记录具体阻塞。整个过程保留已验收提交和本地 `main` 的历史。

### 6.2. 普通推送并核对远端

推送前确认结果包含原分支提交和本次发布提交，并核对远端仍停在已审阅的提交。使用普通推送。禁止使用 `--force`、`--force-with-lease` 或带 `+` 的 refspec。

```bash
git merge-base --is-ancestor "$remote_release" "$publish_commit"
git merge-base --is-ancestor "$release_commit" "$publish_commit"
test "$(git ls-remote --exit-code "$release_fork" "$release_ref" | cut -f1)" = "$remote_release"
git push --no-follow-tags "$release_fork" "$publish_commit:$release_ref"
test "$(git ls-remote --exit-code "$release_fork" "$release_ref" | cut -f1)" = "$publish_commit"
```

远端变化或推送被拒绝时，重新读取远端并核对新增提交，解决后重试。确认原分支指向已验证的同步提交后，在发布结果中写明该提交。GitHub 同步受阻时保留已验证的 Cloudflare 版本，报告实际进度。大版本的 `V<version>` 注释标签保存在本地，除非用户明确授权推送。

## 完成标准

最终汇报包含版本与统一提交、三端实际安装验收、聚焦检查、macOS 签名公证和 Windows Authenticode、Cloudflare 元数据与 Range/缓存验证、差分更新校验（不做全量升级测试）、Homebrew Cask 版本/SHA-256、Tap 中文提交与推送及公开核验、R2 最早版本精确清理，以及 GitHub Fork 原发布分支同步和远端核验。所有发布步骤成功且无待处理故障后才称为“正式版发布完成”。

## Cloudflare 用量复核

在发布前和滚动清理后运行 `node scripts/report-cloudflare-usage.mjs`，使用已有 Wrangler 登录读取数据。命令只读，不修改预算、服务或远端文件。按以下目标核对。

- 全账号每月费用目标低于 10 美元。在 Cloudflare 的 Billing 查看当前账期所有产品、订阅费、用量和税费。滚动 30 天统计与账单周期可能不同。[账号预算提醒](https://developers.cloudflare.com/billing/manage/budget-alerts/)只发送通知。
- [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) 按运行时长计费。滚动 30 天、当月或按最近 7 个完整日推算的 30 天用量达到 30 万 GB·秒时提前核查，留意付费计划的 40 万 GB·秒包含量。触发提示时检查聊天续传与通知服务，避免直接中断用户请求。
- 发布桶 Windows 文件合计目标低于 3,000,000,000 字节。桌面和独立预览路径分别占用空间。普通滚动清理只处理 `releases/`，还需检查 `preview/windows/releases/`。按授权清理过期预览包时先在本地核对归档 SHA-512，保留当前安装包、可回退版本、签名清单和所有差分索引。逐个核对精确路径，禁止使用前缀批量删除。清理后验证签名更新源、安装包和历史索引。

# Windows 开发预览更新

开发预览保留 `EWork Odyssey Dev` 的应用身份和按用户安装路径。已发出的 1.8.6 手动包需要覆盖安装一次带更新配置的预览包。之后在「设置 → 关于」检查更新，下载成功后由用户确认安装并重启。NSIS 缓存中的旧安装包可用于差分下载，缓存或旧索引不可用时会下载完整安装包。

## 更新后提示找不到主进程文件

如 Windows Dev 报错 `ERR_MODULE_NOT_FOUND`，路径以 `resources\app\out\main\index.js` 结尾，请记录原安装目录和版本。先退出客户端，检查系统盘和安装盘的可用空间，以及安全软件是否隔离了程序文件。不要删除 AppData 或从其他版本单独复制 JavaScript 文件。下载同一通道的完整安装包，确认来源和版本，选择原程序目录覆盖安装。启动后核对工作区、会话与版本。

新版安装器处理原目录更新时，会核对注册表路径、程序和卸载器，将压缩包及解压目录放在安装目录所在的卷。空间预算包含压缩包、解压后的程序和 256 MiB 余量。安装器先验证压缩包及启动文件，保留旧目录再替换，切换后再次校验。任一步失败均不启动未验证的程序。若自动恢复受文件占用等因素阻止，保留提示中的旧目录，关闭占用进程后再处理。安装缓存仅在成功后、系统盘有可用空间时写入。首次安装、跨目录迁移和旧安装包不具备相同的回退保证。

## 构建和验收

预览构建在原有 Windows x64 预览配置上通过 `EWORK_WINDOWS_PREVIEW_UPDATE_PUBLIC_KEY` 嵌入 Ed25519 公钥（base64 DER SPKI）。安装包和主程序均保持 `NotSigned`。客户端先验证更新清单签名，再依照清单中的版本、大小和 SHA-512 获取预览安装包。

隔离验收时使用独立密钥和 `EWORK_WINDOWS_PREVIEW_TEST_ORIGIN=http://127.0.0.1:<port>`。只有此模式允许用 `EWORK_WINDOWS_PREVIEW_TEST_VERSION` 为两份临时安装包指定不同版本，源码版本保持原值。正式构建收据拒绝带本机测试地址的包。使用专用 Windows 用户安装第一份包，验证签名异常时拒绝更新，再用同一客户端检查、差分下载、安装和重启。检查旧包缓存、实际 HTTP 206、重启后的版本及用户数据。

在 Windows 11 隔离目录额外验证带空格的非系统盘路径。保留独立用户数据标记，覆盖正常升级和旧版主入口缺失时的修复。对未解压完整、主入口截断、文件独占、第二次重命名失败、切换后入口被移除、安装盘空间不足分别检查失败退出码、原目录和用户数据标记。检查失败时不可执行自动重启。只在隔离测试包注入故障。构建机运行 `test/windows-staged-update.test.js`，确保重新安装依赖后仍然生成入口校验值。

## 发布

验收通过后，从干净的正式构建提交打包。发布者离线持有私钥，构建机只需要同一通道的公钥。生成自包含的签名清单：

```bash
EWORK_WINDOWS_PREVIEW_SIGNING_KEY_FILE=/secure/path/windows-preview.pem \
  node scripts/sign-windows-preview-update.mjs \
  --installer /path/to/sherlock-dev-windows-x64-setup.exe \
  --version <版本号> --output /path/to/manifest.json
```

先发布并校验 `preview/windows/releases/v<版本号>/` 中的预览安装包和同名 `.exe.blockmap`。独立通道首发可以使用 1.8.6，既有手动版仍从 `releases/v1.8.6/` 下载。独立通道后续版本必须递增，两处的安装包都按不可变对象处理。

用发布归档及对应构建收据核对已签清单，最后将单个清单写入 R2 的 `preview/windows/manifest.json`，公开入口为同路径。下载 Worker 对清单禁止缓存，预览清单独立于桌面稳定更新源。回退时恢复前一份已签清单，不覆盖版本目录中的文件。发布后核对清单签名、版本、安装包身份以及真实单段 Range 下载。保留历史差分索引，供跨版本更新时读取。

先部署包含独立预览路由的下载 Worker。按正式发布手册记录 Windows 安装验收，`targets` 使用 `windows-x64-preview`。从本地 `main` 先预演下面的发布命令，确认通道与产物后追加 `--publish`：

```bash
node scripts/publish-windows-preview-release.mjs \
  --assets /path/to/windows-preview-archive \
  --manifest /path/to/manifest.json \
  --acceptance /path/to/acceptance.json
```

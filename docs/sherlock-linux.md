# EWork Odyssey Linux x86_64 与 ARM64

Linux 与 macOS、Windows 从同一个正式 Git 提交和应用版本构建，共用 Electron、应用界面、Harness 和插件策略。AppImage 与 Debian 安装包共同使用 `${XDG_CONFIG_HOME:-$HOME/.config}/sherlock-desktop`，包括工作区记录、会话和应用设置。

## 安装

从[统一下载页](https://updates.evanarts.com/download/ework-odyssey)选择处理器架构。运行 `uname -m` 查看系统架构。x86_64 对应 Debian 的 `amd64`，aarch64 对应 `arm64`。下面的示例使用 x64，ARM64 请把文件名中的 `x64` 替换为 `arm64`。在 Debian 或 Ubuntu 桌面上安装 `.deb`。在采用 glibc 的其他发行版上，可使用 AppImage 并按发行版提示安装 FUSE 2 和 Electron 所需的桌面库。

```sh
sudo apt install ./sherlock-linux-x64.deb
```

```sh
chmod +x sherlock-linux-x64.AppImage
./sherlock-linux-x64.AppImage
```

应用工厂从 GitHub 构建项目依赖 Bubblewrap 和系统的用户命名空间支持。Debian 或 Ubuntu 可通过 `sudo apt install bubblewrap` 安装。应用在无法建立隔离的环境中会停止构建。

登录凭据使用桌面环境的密钥存储，例如 GNOME Keyring 或 KWallet。AppImage 启动器会探测非特权用户命名空间，受限时打包工具会退回到无 Chromium 沙箱的启动方式。此类 Debian 系发行版应使用 `.deb`，安装程序会为客户端配置 Chromium 沙箱。

## 构建和验证

从同一 Git 提交在 Linux x86_64 上使用 Node.js 22 执行 `ONNXRUNTIME_NODE_INSTALL=skip npm ci`。原生语音模块需要 CMake、C/C++ 工具链和 make。记忆嵌入与语音识别使用随包提供的 CPU 运行时。正式构建使用与 macOS 同源的插件清单。先从已经准备好的正式插件目录提取可移植源包，在 Linux 上安装该平台的原生依赖。源包应包含 `package.json`、`cordis.patch.yml`、`pnpm-lock.yaml` 和 `vendor/` 下插件策略列出的插件源。Linux 脚本会从当前 Git 提交取本仓库的运行时包。源包应保留在构建产物仓库里，并以 SHA-256 固定每次构建的输入。仅打包产品文件，省略用户设置、凭据、会话以及 macOS 上安装出来的依赖树。

```sh
SHERLOCK_PLUGIN_PROFILE_SOURCE=/absolute/path/to/portable-profile \
SHERLOCK_PLUGIN_PROFILE_SOURCE_KIND=portable \
npm run package:linux:x64
```

产物为 `dist-linux/sherlock-linux-x64.AppImage`、`dist-linux/deb/sherlock-linux-x64.deb` 和 AppImage 的 `dist-linux/latest-linux.yml`。打包过程在 Linux 上装配锁定版本的 Python 及办公任务依赖。

安装 Debian 包后，在 X11、Xvfb 或 Wayland 会话中使用普通账户运行 `node scripts/verify-packaged-linux.mjs /usr/bin/ework-odyssey`，验证实际安装入口、运行时、侧栏、主工作区与快捷键。应用工厂的 Linux 隔离测试使用 `EWORK_TEST_LINUX_FACTORY_SANDBOX=1 npm test -- test/app-factory-build.test.ts`，要求运行环境允许 Bubblewrap 创建命名空间。

## Linux 快捷键与桌面环境

左上角的红色圆钮关闭窗口，黄色圆钮最小化，绿色圆钮直接进入全屏并覆盖系统底栏。全屏时将鼠标移到左上角或用键盘聚焦窗口按钮，即可再次使用绿色圆钮退出。

浏览器和图像工厂标签页使用 `Ctrl+T`、`Ctrl+W` 和 `Ctrl+Shift+T`。画布多选和图像旋转使用 Ctrl，菜单提示使用 Linux 键名。应用窗口通过桌面环境的关闭按钮或 `Alt+F4` 关闭。Alt 单独按下时保留给画布操作。应用内快捷键走共用逻辑，X11 和 Wayland 的全局快捷键、输入法、剪贴板和窗口行为需要分别验收。

## 同源发布

一个功能修改进入共用主分支后，由同一发布提交在各平台独立构建。Linux Release CI 从仓库变量 `SHERLOCK_LINUX_PROFILE_URL` 和 `SHERLOCK_LINUX_PROFILE_SHA256` 读取固定的插件源包，使用与 macOS 相同的版本号构建。配置后，启用的 Linux 构建和桌面启动检查必须通过，发布流程才会继续。

按[正式发布手册](sherlock-formal-release-runbook.md)归档 AppImage、Debian 包、更新清单和构建收据。三端安装验收通过且不可变资源验证完成后，Linux 更新与其他平台同时开放。AppImage 由客户端更新器更新。Debian 客户端从同架构更新清单打开版本化 `.deb` 的下载地址，再用系统包管理器安装。核对版本、SHA-512、不可变缓存和 Range/206。有上一版 AppImage 时，使用其差分索引校验合成包。

## ARM64 构建

ARM64 使用同一个 `scripts/package-linux.mjs` 和 Electron 配置。在 Linux ARM64 的构建机安装 libcap-dev 和 libselinux1-dev 后使用 `npm run package:linux:arm64`。Python 和原生 wheels 采用独立的 `build/task-runtime/linux-arm64.json` 锁文件，AppImage 清单使用 `latest-linux-arm64.yml`。安装包名称采用 `sherlock-linux-arm64`。构建过程会在 ARM64 上编译并试用插件终端，随包提供原生 Bubblewrap。ARM64 与 x64 使用相同的更新服务和不同的架构清单，升级时不能跨架构复用安装包。可以设置仓库变量 `SHERLOCK_LINUX_ARM64=true` 让同一 Release 工作流构建两种 Linux 架构。

## 系统能力

Linux 的窗口按钮、系统对话框和密钥存储使用本机桌面环境。桌面入口与 Electron 的应用 ID 一致，Wayland 全局键由 XDG Desktop Portal 和当前桌面环境处理。AppImage 用户可通过桌面环境集成应用入口，供需要应用身份的系统门户识别。

- **研究与对话语音。** 使用随包附带的 Whisper 多语言模型和本地录音设备。麦克风按钮可用，焦点在研究工作区时也可使用 `Alt+Shift+V` 开始或结束。Linux 支持本地 PipeWire 的 PulseAudio 接口、PulseAudio 或 ALSA。录音保留在内存中，应用不会为识别上传音频。[Whisper.cpp](https://github.com/ggml-org/whisper.cpp)
- **桌面电脑控制。** 仍由已启用的插件和会话授权控制。Linux 使用 Cua Driver 和 AT-SPI。原生 Wayland 的窗口截图与输入能力随合成器和已授权的门户而变，后台操作不可用时会返回原因。运行期间可用 `Ctrl+Shift+Esc` 紧急停止，应用内也保留停止入口。[Cua Driver 支持说明](https://github.com/trycua/cua/blob/main/libs/cua-driver/docs/action-support.md)
- **YouTube。** 研究卡片使用官方嵌入播放器。登录键通过系统浏览器打开同一视频，登录会话保留在系统浏览器中。卡片被限制嵌入时也可在系统浏览器按原时间点观看。[Google 登录政策](https://developers.google.com/identity/protocols/oauth2/policies) · [YouTube 嵌入要求](https://developers.google.com/youtube/terms/required-minimum-functionality)
- **合盖运行。** Linux 通用设置通过 logind 对合盖信号与睡眠分别请求临时锁，应用退出即释放。低电量或内核报告过热时恢复正常睡眠，登录恢复时使用非交互授权。需要目标笔记本实测合盖及恢复。[logind 电源设置](https://www.freedesktop.org/software/systemd/man/latest/logind.conf.html)

正式验收还应按目标 Linux 发行版与架构确认系统输入法、跨应用剪贴板、全局快捷键、音视频、Office 文件和更新。

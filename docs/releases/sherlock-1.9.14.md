# EWork Odyssey 1.9.14

## 中文

- 升级启动 · 内置插件和依赖未变且关键文件齐全时直接复用，减少重复复制。需要安装插件时，客户端仍可响应退出操作。
- Mac 首次启动 · 升级后首次打开时，为后台服务预留更长的启动时间，减少慢启动时的超时提示。
- 自动恢复 · 后台服务启动超时后，客户端会在确认原进程退出后自动重试一次。启动日志也会记录各阶段耗时，方便排查。

## English

- Plugin reuse · Updates skip copying unchanged plugins and dependencies when key files are present. You can still quit while plugins are being installed.
- First launch on Mac · After an update, the background service has more time to start before the app reports a timeout.
- Automatic recovery · If startup times out, the app confirms the previous process has exited and retries once. Startup logs now include timings for each stage.

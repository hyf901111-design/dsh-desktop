# 应用工厂中的 Next.js 项目

在应用工厂对话中发送公开 GitHub 仓库地址并要求部署。macOS、Linux 与 Windows x64 客户端识别仓库根部的 Next.js 依赖，使用已提交的 npm 或 pnpm 锁文件构建生产版本。仓库同时使用 Vite 时优先使用 Next.js。当前支持根目录单应用与标准的 `.next/standalone` 输出。自定义启动脚本、独立的 monorepo 子项目和自定义构建输出目录需要单独适配。

浏览器资源和服务端来自同一份固定提交。页面、路由处理程序和 Server Actions 经应用专属来源访问隔离的 Node 服务。macOS 和 Linux 使用私有 Unix 套接字。Windows x64 使用 AppContainer 专属命名管道，Job Object 管理整个服务进程树。客户端退出或服务闲置十分钟后会回收进程，再次打开时重新启动。

## 项目设置

只浏览公共页面时可直接预览。Windows x64 的构建及预览服务在离线隔离环境中运行，Google Fonts 可使用项目自带的字体文件。以下项目设置适用于 macOS 和 Linux。

需要数据库、身份验证或外部行情组件时，由本机用户在客户端数据目录中配置 `app-factory/runtime-settings/<应用来源主机>/<提交 SHA>.json`。预览框地址栏来源中的 `app-…` 是主机名。文件必须属于当前用户且权限为 600。设置按账户、应用、草稿或发布视图和源码提交隔离，重新打开预览时生效。仓库代码不能写入设置目录。

- `env` 是传给服务端的环境变量对象。构建可使用的 Google Fonts 下载独立处理。构建流程不会读取此文件中的密钥。
- `scripts` 和 `frames` 是用户为该项目允许的 HTTPS 脚本和嵌入页面来源，例如 `https://s3.tradingview.com` 和 `https://www.tradingview-widget.com`。只配置愿意让该应用执行和显示的提供方。
- `localService: true` 允许访问专属本地服务套接字。路径为 `/private/tmp/ework-service-<标识>/service.sock`。标识取 UTF-8 编码的 `JSON.stringify([bundles目录绝对路径, 应用来源主机, 提交SHA])` 的 SHA-256 前 32 位十六进制。套接字目录属于当前用户且权限为 700。本地数据库需先启动。未设置时，服务端只通过预览进程的私有套接字接收页面与 API 请求。

- `upstreams` 列出服务端可以访问的公共 HTTPS 来源。运行时的 Node fetch 使用独立代理连接这些域名，每次连接校验解析地址。数据库连接与浏览器图表分别使用上述本地服务和嵌入来源设置。

服务端会话 Cookie 在当前客户端进程中按应用、预览范围和源码版本保存。重启客户端后需要重新登录。

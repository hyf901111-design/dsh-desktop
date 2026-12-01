# EWork Odyssey 1.8.5

## 中文

- **体积与响应速度** · Apple 芯片 Mac 的安装包精简了原生组件。长对话里的输入和滚动更顺畅，切换含大量会话的工作区时等待更短。
- **恢复工作现场** · 从「最近使用的会话」打开画板、看板、笔记、表格或演示，直接回到对应的工作区。加载期间会显示与内容布局一致的占位，从应用返回对话首页时也不再闪过旧消息。
- **最近使用的会话** · 发送消息、修改文档或整理看板后，项目会移到列表前面。回看历史、切换页签时，列表保持原有顺序。
- **在画板上改图** · 打开已有海报，在右侧对话里描述要改的标题、背景或主题。已完成的文字和图像修改会逐层显示并短暂高亮；遇到中断时，可以保留已经完成的修改，继续处理剩余部分。
- **品牌配色** · 直接点选画板上的品牌标识或其容器背景，分别调整颜色。连续拖动选色可以一次撤销，保存和导出会保留选定的配色。
- **对话中的表格** · 告诉助手「在当前对话中插入一个表格」，即可在消息中查看和使用原生表格组件。也可以在知识库里指明 Markdown 文件名，让助手读取或保存该文件。
- **研究看板** · 在看板右侧对话里创建研究工作台，组件会出现在当前看板。生成过程中仍可手动调整已有卡片，重新打开大型看板时会优先载入可见内容。
- **日常操作** · 在消息中心点开通知会自动标记为已读。输入斜杠命令时，菜单跟随当前输入框；在「设置 → 关于」可以重看创建应用的入门介绍。

## English

- **Download size and responsiveness** · The installer for Apple silicon Macs now includes fewer native components. Typing and scrolling in long conversations are smoother, and switching workspaces with many sessions takes less time.
- **Resume your work** · Open a canvas, research board, note, spreadsheet or presentation from Recent conversations to return to its workspace. A placeholder follows the document layout while it loads. Returning to the chat home screen no longer flashes old messages.
- **Recent conversations** · Sending a message, editing a document or arranging a research board moves it up the list. Reviewing history and switching tabs preserve the order.
- **Edit images in chat** · Open an existing poster and describe a change to its title, background or theme in the side chat. Completed text and image edits appear and briefly highlight as they arrive. If a task stops partway through, you can keep completed edits and resume the remaining work.
- **Brand colors** · Click a brand mark or its container background on the canvas to change their colors separately. A continuous drag in the color picker takes one undo. Saved and exported images keep the chosen colors.
- **Tables in chat** · Ask to insert a table in the current conversation to view and use a native table directly in a message. In the knowledge base, you can also ask the assistant to read or save a Markdown file by name.
- **Research boards** · Create a research workbench from a board’s side chat and its components appear on that board. You can adjust existing cards while the workbench is being generated. Reopening a large board loads visible content first.
- **Everyday controls** · Opening a notification in the message center marks it as read. Slash menus follow the active composer. Under Settings → About you can replay the introduction to creating an app.

## 发布范围

- [macOS Apple Silicon 安装包](https://updates.evanarts.com/releases/v1.8.5/sherlock-mac-arm64.dmg)。已安装的客户端也可使用内置更新。
- [Windows x64 开发预览版](https://updates.evanarts.com/releases/v1.8.5/sherlock-dev-windows-x64-setup.exe)。这是未签名的手动安装包，应用名称为 EWork Odyssey Dev。
- Linux x64 提供 [AppImage](https://updates.evanarts.com/releases/v1.8.5/sherlock-linux-x64.AppImage) 和 [Debian 安装包](https://updates.evanarts.com/releases/v1.8.5/sherlock-linux-x64.deb)。

## 发布验证

2026-12-02 开放本版下载。三端的构建提交均为 `6b2e714170acc390be35401411d79a21a4d5e894`。发布相关的 126 项聚焦测试和 TypeScript 类型检查通过。

- **macOS Apple Silicon**　Developer ID 安装包与旧签名兼容更新包均已验签，按本次要求跳过 Apple 公证。实测 macOS 默认 Gatekeeper 会阻止直接打开带下载隔离标记的安装镜像或应用。安装镜像由 849.9 MiB 减至 734.5 MiB，较 1.8.4 缩小 13.6%。已验证旧配置迁移、首次启动引导，以及在「设置 → 关于」重看后按 Esc 返回关于页。
- **Linux x64**　已在 Debian 12 验证 AppImage 全新启动，并在统信 UOS 20 验证使用 .deb 从 1.8.4 升级。覆盖中文输入、剪贴板、终端和离线语音，以及右侧对话的模型切换。
- **Windows x64 开发预览版**　已在 Windows 11 ARM64 虚拟机使用标准用户安装未签名的 x64 预览版，并从开始菜单启动。该环境首次约 31 秒显示准备窗口、129 秒显示工作区。再次启动约 15 秒进入工作区。
- macOS 两个更新源和 Linux x64 更新源均已公开提供 1.8.5。使用 1.8.4 的原始 ZIP 和公开差分索引重建 1.8.5，两个通道的 SHA-512 均与本地签名包一致。

| macOS 更新通道 | 传输字节 | 复用字节 | Range 请求 |
| --- | ---: | ---: | ---: |
| 标准 | 207,917,227 | 703,674,636 | 1,274 |
| 旧签名兼容 | 367,122,558 | 630,351,305 | 1,411 |

- Homebrew Cask 已同步，DMG 的 SHA-256 为 `1b99882bffa05de295db86b5fb9d7f04ff28d03d1d88c6a06892da300b024a14`。[软件源提交](https://github.com/awake-ai-lab/homebrew-tap/commit/b5cc66a48d328c17be9f02a2e2a7668bb5aba98a)
- 已清理 1.8.3 的三个旧安装包，并验证该版本的两个历史差分索引仍可访问。

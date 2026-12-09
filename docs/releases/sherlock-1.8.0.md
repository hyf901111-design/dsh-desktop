# EWork Odyssey 1.8.0

适用于 Apple Silicon Mac。

## 中文

- 「创建新应用」支持直接用对话生成应用，也可先在原型画板上绘制参考界面。生成后可在中央试用，在「管理我的应用」中找到草稿、继续编辑或发布。
- 可从 GitHub 部署支持的 Vite 项目。客户端按固定提交构建并保留多文件预览。应用也可以导入素材和 GLB 模型，并在离线预览中使用。
- 可以直接标注应用预览中的控件或区域，把备注交给右侧对话，按标注修改。应用预览支持全屏和键盘操作。
- 重新打开应用会话时，回到离开时的应用界面。发送需求时留在当前创建页或预览。需要你决定时，输入框会弹出选项并等你提交。
- 应用开始写入时才显示生成蒙版。修改过程中可以看到单行源码实时滚动，文字高光随写入流动，两端渐隐。
- 对话回复恢复用时显示。展开后可按顺序查看执行进度、实际工具操作及结果。生成的图片和尺寸显示在消息操作按钮上方。
- 改善长任务的连接恢复和续写，尽可能保留当前草稿和已完成的操作。任务中断后，可以从原会话继续或换模型接着处理。
- 笔记和其他工作区的对话可以交付已下载并核验的公开附件，并从交付卡片打开文件。

## English

- Start in Create App with a chat request, or sketch a reference layout on the prototype canvas. Try the result in the center pane and find drafts in Manage My Apps to edit or publish them.
- Deploy supported Vite projects from GitHub. The desktop app builds a pinned commit and keeps the multi-file preview. Apps can also import assets and GLB models for offline preview.
- Mark a control or area in an app preview and send the annotation to chat to guide an edit. App previews support fullscreen and keyboard interaction.
- Reopening an app conversation restores the view you left. Sending a request keeps the current creation page or preview open. When a decision is needed, the composer presents choices and waits for your submission.
- The app generation overlay appears when a write starts. During edits, a line of source scrolls live, with a light sweep across the characters and fades at both ends.
- Replies show elapsed time again. Expand it to see progress, tool actions, and results in order. Generated images and dimensions appear above the message action buttons.
- Long tasks recover more reliably from connection interruptions and preserve the current draft and completed work where possible. Resume from the same conversation or choose another model to continue.
- Conversations in Notes and other workspaces can deliver downloaded, verified public attachments and open them from the delivery card.

## 发布范围

本版提供 macOS Apple Silicon 安装包、标准更新和旧签名兼容更新。安装包使用 Developer ID 签名，本次跳过 Apple 公证。

## 发布验证

- 构建提交为 `afbc74c716dece1e7dc6ca67b8737314fcf27c45`。283 项聚焦测试与 TypeScript 类型检查通过。
- 验证了标准安装包和兼容更新桥的签名及完整性。签名客户端已实测进入主界面，旧配置迁移、原有配置保留及新旧客户端并存通过。
- 两个公开更新源已核对版本、包校验值和中英文日志。直接下载入口通过文件名、缓存策略和单段 Range 检查。 [macOS Apple Silicon 安装包](https://updates.evanarts.com/download/EWork-Odyssey-mac-arm64.dmg)
- 使用已验证的 1.7.5 本地 ZIP 和公开 blockmap 验证差分更新。两个通道均以单段 Range/206 获取数据，合成包的 SHA-512 与本地签名构建一致。

| 通道 | 传输字节 | 复用字节 | Range 请求 |
| --- | ---: | ---: | ---: |
| 标准通道 | 135,586,835 | 903,711,603 | 374 |
| 旧签名兼容通道 | 189,519,534 | 936,275,048 | 509 |

- Homebrew Cask 已同步并核验公开内容。DMG 的 SHA-256 为 `5820c7a5d30853bebebb1c824a417cf881e5547cb019e667dae1f4c0233402cf`。 [软件源提交](https://github.com/awake-ai-lab/homebrew-tap/commit/7dacc2217754a073aff5bc18cee3dcc84358c50f)
- R2 从最老版本依次清理 1.7.1、1.7.2、1.7.3、1.7.4，共 20 个对象。发布桶剩余 6,981,832,475 字节，低于 10 GB。已复核 1.7.5 和 1.8.0 的版本资源。

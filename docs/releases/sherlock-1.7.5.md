# EWork Odyssey 1.7.5

适用于 Apple Silicon Mac。

## 中文

- 改善高负载下对话首页的显示稳定性。主题背景会随渲染负载调整，并在图形上下文恢复后重新绘制，减少卡顿、闪烁和背景空白。
- 会话更多菜单新增「删除会话」。想保留记录时可选择归档，在「设置」的归档管理中按工作区查找、搜索、只读预览或恢复会话，也能找回此前归档的记录。
- 归档会将会话日志和派生子会话一起移入归档目录，恢复时可移回。已交付的工作区文件在归档后仍可从历史记录中识别。
- 对话交付卡片的「打开方式」中新增对应的客户端应用入口，例如可用「在演示中打开」查看 PPTX。只有文件名的交付记录也会按该会话的工作目录查找文件。
- 右侧对话的添加按钮跟随当前应用。在演示中可将回复添加到演示文稿，切到表格后会隐藏添加到画布的按钮，避免内容落到之前的研究看板。
- 可以将右侧文件目录或知识库中的文件直接拖到对话输入框引用。拖动文件时，右侧面板不再显示用于分屏的白色蒙层。
- 在「探索」点「制作演示文稿」会打开对话首页并填好提示词。在空白演示工作区也可以直接对话制作 PPT，完成后会在中央打开成稿。已有文稿时可以继续参考和编辑当前幻灯片。
- 看板和工作区的更多菜单使用磨砂背景并完整显示操作项。在浏览器中点会话的更多按钮时，当前网页会保持打开。
- 图像选区的评论气泡显示在图层和品牌资产面板上方。框选提交后，右侧显示处理进度，并用当前画布和框选区域执行编辑。
- 选中背景图片后，可以拖动图片本体来移动底图，也可以拖动四角锚点调整尺寸。文字、色块和品牌图形保持各自的位置。按住 Command 拖动选中元素的锚点可旋转，调整支持保存和撤销。
- 在图像应用的右侧对话中编辑海报模板时，可识别并分别更新标题、产品资料、版式色块、品牌图形和配图，各元素仍可编辑。

## English

- The conversation home screen adapts its animated background to rendering load and redraws it when the graphics context returns. This reduces stutter, flicker, and blank backgrounds under load.
- Workspace conversations now have a Delete action. To keep a conversation for later, archive it and open Settings to find it by workspace, search its title, preview its history, or restore it. Previously archived conversations appear there too.
- Archiving moves the conversation logs and derived conversations into the archive directory together. Restoring brings them back. Delivered workspace files can still be identified from archived history.
- The Open With menu on delivered files now offers the matching desktop app, including Presentations for PPTX files. Deliveries recorded with only a filename resolve against that conversation’s working directory.
- Reply actions in the right panel follow the active app. In Presentations you can add a reply to the deck. In Spreadsheets the canvas action is hidden so a reply cannot accidentally go to an earlier research board.
- Drag a file from the right-hand file tree or the knowledge library into the message composer to reference it. File drags no longer trigger the pale split-panel overlay.
- Create Presentation in Explore opens a new chat with an editable prompt. In an empty Presentations workspace, ask for a deck and the finished PowerPoint opens in the center. When a deck is already open, chat can reference and edit its slides.
- Board and workspace menus use a frosted background and show their actions together. Opening a conversation’s menu while browsing keeps the current web page in view.
- Image selection comments appear above Layers and Brand Assets. Submitting a selection shows progress in chat and edits the selected area using the active canvas.
- Select the background image and drag it to move it, or drag a corner handle to resize it. Text, shapes, and brand artwork keep their positions. Hold Command and drag a handle to rotate a selected element. These changes can be saved and undone.
- Chat can edit poster templates layer by layer, updating headings, product details, colors, brand artwork and imagery. Each element remains editable.

## 发布范围

本版提供 macOS Apple Silicon 安装包、标准更新和旧签名兼容更新。安装包使用 Developer ID 签名，按本次发布要求跳过 Apple 公证。

## 发布验证

- 构建提交 `d9956e78746c39b3938ddfbf9bf4b44e2ade4c2f`。719 项发布和相关功能检查、类型检查和生产构建通过。验收批次已合并至本地 main。签名版在隔离配置中打开主界面，旧配置迁移与 DSH Desktop 共存检查通过。
- App 和 DMG 使用 Developer ID 签名，旧客户端兼容桥保留原更新证书。已核验 DMG 内应用、两个签名要求和旧桥运行时依赖。按本次发布要求跳过 Apple 公证。
- 两个公开更新源均提供 1.7.5 和中英文更新日志。已核验固定版本资源和稳定下载地址的缓存、文件名、单段 Range 与 blockmap，并核对上传文件完整性。
- 使用本地验证过的 1.7.4 ZIP 与公开版本资源，分别重建两个 1.7.5 ZIP。两份文件的 SHA-512 均与签名发布包一致。未执行全量升级。

| 通道 | 完整包（字节） | 传输（字节） | 复用（字节） | Range 请求 |
| --- | ---: | ---: | ---: | ---: |
| 标准 | 1,031,128,654 | 103,267,026 | 927,861,628 | 291 |
| 旧签名兼容 | 1,114,299,753 | 153,414,988 | 960,884,765 | 418 |

- Homebrew Cask 已同步到 1.7.5，Tap 提交 `dd99f990e1226211b2d7223b5641bd799b3ab56d`。公开 Cask 的 DMG SHA-256 为 `049fc530a677a6c81e1f76b1ca01ec82cd9d83fd91c4e836ec67df4fdf1a1559`。
- 滚动清理移除了 1.7.0 的五个版本资源。1.7.4 的两条差分基线均可访问。

[下载 EWork Odyssey 1.7.5（macOS Apple Silicon）](https://updates.evanarts.com/releases/v1.7.5/sherlock-mac-arm64.dmg)

# EWork Odyssey 2.1.3

## 中文

- 小镇里的电脑 · 在富凯办公区找到已分配给智能体的工位，或回到家里。将鼠标移到显示器上，点击「观察屏幕」，就能在里面使用完整的奥德赛。
- 屏幕里的小镇 · 从电脑里再进小镇，上一层显示器和周围环境会保留下来。文字、图标和菜单随屏幕等比缩小。点击左上角「返回小镇」，镜头会拉回原来的工位或家里。
- 共用记录 · 在小镇电脑里向模型提问或打开应用，使用的仍是当前账号。退出电脑后，可以在原来的客户端继续查看会话和已保存的成果。
- 地图与镜头 · 进出电脑时，镜头动画和场景加载可以同时进行。离开地图或退出电脑后，会及时释放用过的图层和桌面截图，减少反复进出的内存占用。
- 市场与导览 · 试搭家具时可以直接切换六类柜台。首次打开 2.1.3 时会再播放一次小镇导览，点「进入小镇」即可打开地图。
- 游戏文件夹 · 首页和应用程序菜单里的四款奥德赛游戏收进了「游戏」文件夹。点开文件夹即可选游戏，原有存档继续保留。
- 研究看板 · 切换看板页签时会保留已打开的交互卡和操作状态。暂停自动刷新后仍可手动取数。只读成员也能在表格内搜索。
- 笔记与演示 · 修复放大阅读时导出菜单意外关闭的问题。演示文稿重新打开后保留连续空格，双击标题时画布不再跳动或误增文本框。
- 表格与图像 · 表格右键菜单恢复组件库和跨分类搜索。图像编辑器更可靠地保留粘贴时的图层引用，重新打开旧画布时保留手动修改的标题。
- 启动与更新 · 加快 Mac 首次准备内置插件的速度。更新失败时能看到更具体的原因，客户端也会避免反复下载和解压已被签名校验拒绝的同一份更新包。

## English

- Computers in E Fund Town · Find a desk assigned to an agent in the Fukai office or go home. Hover over the monitor and click the screen to use the full Odyssey client.
- A town inside a screen · Enter town again from the computer. The previous monitor and its surroundings stay in view as text, icons and menus scale together. Select Back to town at the top left to return to the same desk or home.
- Shared history · Ask a model a question or open an app on a town computer using your current account. Your conversations and saved work are available in the original client when you leave.
- Maps and camera movement · Rooms load while the camera moves. Odyssey releases map layers and desktop images as you leave to reduce memory use across repeated visits.
- Market and tour · Switch between six counters while trying out furniture. The town tour plays once when you first open 2.1.3. Select Enter town to open the map.
- Games folder · Open Games on the home screen or in the applications menu to find all four Odyssey games. Your existing saves are still available.
- Research dashboards · Switching tabs preserves open interactive cards and their state. You can refresh data manually while automatic updates are paused. Viewers can also search within tables.
- Notes and presentations · The export menu stays open in the enlarged reading view. Presentations retain consecutive spaces when reopened. Double-clicking a title no longer moves the canvas or adds an extra text box.
- Spreadsheets and images · The spreadsheet context menu offers the component library and search across categories again. Pasting in the image editor preserves layer references more reliably, and reopening an older canvas keeps your custom title.
- Startup and updates · Built-in plugins are ready sooner on first launch on Mac. Update errors explain what went wrong, and Odyssey avoids repeatedly downloading and unpacking an update that failed signature verification.

## 发布验证

三端安装包来自同一份本地 main 提交 `9d29a0b481e1cd60adbab997bad492b36fcb4d47`。Mac 标准和兼容通道、Linux x64 和 ARM64、Windows x64 Dev 的更新源均已切换到 2.1.3。五份线上清单的中英文各 10 条更新与「设置 → 关于」逐条一致。

使用已经看过 2.1.2 导览的隔离配置，确认首次进入 2.1.3 主界面会再播放小镇视频，点「进入小镇」可以打开地图。同一配置重启后不再弹出。安装包验收还覆盖聊天、联系人和两种模型的请求路由。模型使用隔离服务，未发起真实付费调用。市场在游客状态下验证到登录提示，未发生交易。

### 差分下载

| 2.1.2 → 2.1.3 | 增量数据 MiB | 含新索引 MiB | 含新旧索引 MiB | 完整包 MiB | 含新索引占比 | 单段请求数 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Mac 标准通道 | 58.68 | 59.58 | 60.47 | 894.94 | 6.66% | 305 |
| Mac 兼容通道 | 66.11 | 67.07 | 68.03 | 976.90 | 6.87% | 304 |
| Linux x64 | 49.44 | 50.34 | 50.34 | 870.57 | 5.78% | 70 |
| Linux ARM64 | 49.22 | 50.11 | 50.11 | 865.97 | 5.79% | 69 |
| Windows Dev x64 | 52.27 | 53.07 | 53.86 | 803.69 | 6.60% | 87 |

以上数据来自公开地址的单段 Range 实测。重建文件与构建产物逐字节一致并通过 SHA-512 校验。客户端可复用已有旧包时，只需下载变化的内容和缺少的索引。Linux 使用内嵌索引。表内不含 HTTP 请求头和网络重试，未命中旧包缓存时仍可能下载完整包。

对 2.1.0、2.1.1 和 2.1.2 各五条路径完成本地重建，另在公网验证 Windows 从 2.0.1、2.1.0 和 2.1.1 跨版差分。主要变化来自预加载脚本、演示编辑器源码归档和小镇页面。

### 各平台验证范围

- macOS Apple Silicon 的 DMG 和两条 ZIP 通道均通过签名检查，兼容包另核对旧标识和内部应用。按本次要求跳过 Apple 公证。带下载隔离属性的公开安装包在本机未获 Gatekeeper 放行。使用测试钥匙串，先后启动 DSH 和奥德赛检查配置迁移和数据隔离。本项没有测试两款应用同时运行。
- Windows 11 ARM 虚拟机使用独立账号运行 x64 安装包。Dev 通道以 Ed25519 验证更新清单。安装器和主程序没有 Authenticode 签名，未开启 Windows 正式签名通道，未在物理 x64 电脑上复测。应用内从 2.1.2 实际升级到 2.1.3，下载 54,807,715 字节差分数据，没有回退到全量包。原路径自动重启后出现导览，再次启动没有重复。新缓存的 SHA-512 和 40,063 个分块均匹配。
- Linux 在虚拟环境解包运行两种 AppImage。ARM64 原生运行，x64 使用指令翻译，另在统信 UOS 桌面验证窗口和输入。
- 公网核验 16 个文件与下载路径的缓存和分段响应，以及 12 种中英文下载页与安装指南组合。Homebrew Cask 2.1.3 的 DMG SHA-256 为 `bb47ea5a38c5db8d28a9e534b7d3ea8e15cf5a4b0239d02b9417d3c269b35bfc`，Tap 提交为 `a5436acdb4752f3fc7034c5b95a53f87b8489c06`。

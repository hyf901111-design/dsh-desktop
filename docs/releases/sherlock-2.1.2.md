# EWork Odyssey 2.1.2

## 中文

- 小镇地图 · 进入小镇时，镜头更靠近中央广场。办公区、图书馆和剧院更容易看清，沿南桥可以找到餐厅与市场。
- 新版导览 · 首次启动 2.1.2 时会播放小镇新地图导览，镜头从广场推近富凯办公区。看过上一版介绍的用户也会看到一次。
- 场景与座位 · 富凯恢复为一层、41 个工位。各场景移除了多余的楼层选项。没有固定座位也能进入，访客到达富凯后会出现在公共区。
- 分身视角 · 点击场景里的自己，或点击输入框旁的头像，就能让镜头跟随分身。再点一次回到原来的视角。
- 串门与逛市场 · 去同事家或逛市场时也能看到自己的分身。点击同组织的屋主，可以直接在右侧打开私聊。
- 剧院联机 · 剧院按入场时选择的组织显示分身、观众和放映内容。属于多个组织的用户切换组织后，剧院会重新核对在场人员。
- 场景对话 · 切换组织后，剧院会分别恢复各组织的对话历史和输入草稿。场景里的分身回复也限定在当前组织内。
- 手动调位 · 管理员可以点选角色再选空位，也可以按编号调位或交换座位。座位表只标记已安排的位置。调整住宅时，可以按地块编号选择新址。
- 批量排座 · 管理员可以在当前组织内搜索并勾选多位分身，预览随机分配的空座，满意后再保存。已有座位保持不变，用户自己选定的场景优先。

## English

- Town map · Start closer to the central square for a clearer view of the office, library and theater. Follow the south bridge to the restaurant and market.
- Town tour · The first time you open 2.1.2, the updated map leads you from the square into the Fukai office. The tour appears once even if you watched the previous one.
- Venues and seats · Fukai has one floor with 41 desks. Extra floor selectors are gone across town. You can enter without an assigned seat and arrive in the common area at Fukai.
- Follow your avatar · Select your avatar in a scene or the portrait beside the message box to follow yourself. Select it again to restore your previous view.
- Visits and shopping · Your avatar now appears in the market and when visiting a home. Select a host in your organization to start a private chat in the side panel.
- Theater sessions · The theater shows avatars, viewers and presentations for the organization you chose on entry. Switching organizations refreshes who is in the room.
- Scene chats · The theater keeps separate drafts and conversation history for each organization. Avatar replies stay within the current organization.
- Manual placement · Administrators can select a person and a vacant seat, move by seat number or swap seats. The chart marks only assigned seats. Homes can also be moved by plot number.
- Group seating · Administrators can search for people in the current organization and preview random placements in vacant seats before saving. Existing seats stay put, and each person’s own venue choice takes priority.

## 发布验证

- macOS Apple Silicon、Windows Dev x64、Linux x64 和 ARM64 均从提交 `1e23d76f57685ad93df38ce6a547caaf5e55ac2f` 构建。核对了 13 个发布文件，客户端关于页和五个更新源的中英文说明各有 9 项，内容一致。
- 197 项发布检查、475 项小镇相关测试和 38 项 Windows 与差分专项测试通过。验证了中英文界面、消息、联系人及旧配置迁移。模型调用使用隔离测试服务。
- 小镇导览覆盖 18 个启动场景。四种构建都验证了旧版已读用户升级后自动播放一次、重启不再打扰。新版片头展示中央广场，随后推近富凯并进入办公区。Mac 另用同一份配置从 2.1.1 切换到 2.1.2，核对两版记录和「设置 → 关于 → 重看小镇介绍」。
- 四个场景在隔离环境完成 26 次保存和回读，覆盖手动调位、交换、批量随机排座、满座和住宅调位。批量操作保留原有手动座位。线上核对了后台资源、座位配置和组织隔离，未用正式人员数据试写。14 项服务探测通过，检查了 7 个服务的部署记录。
- 在 Windows 11 ARM 虚拟机的普通用户账号中运行 x64 客户端。2.1.1 通过公开预览更新源取得 2.1.2，应用内安装后原路径自动重启，保留了配置和桌面、开始菜单快捷方式。新版首次启动写入导览记录，重启未重复弹出。再次检查显示已是最新版本，安装器和差分索引缓存均与发布包一致。
- Windows Dev 仍使用独立预览通道，更新清单通过 Ed25519 验签，安装器和主程序未签署 Authenticode。Linux 使用 AppImage。Mac 双通道签名已验证，本版按要求跳过 Apple 公证。官网下载的 DMG 与归档一致。在这台 Mac 上，Gatekeeper 拒绝了带隔离标记的 DMG 和其中的应用。未绕过系统限制，启动验证使用本地签名包。
- 核对了[下载页](https://updates.evanarts.com/download/ework-odyssey)及中英文安装说明，核对了 16 条公开资源路径的响应和缓存策略。[Homebrew Cask](https://github.com/awake-ai-lab/homebrew-tap/commit/8858db2a6ea662bf4982390ace39d6b80f0dde04) 已同步到 2.1.2，DMG 的 SHA-256 为 `73328cdea5a850425ab525102fcd89afa7cd1929014ef6454927701b698fd995`。

## 差分更新

使用已发布的旧安装包和公网单段 Range 请求重建新版，8 条路径均通过 SHA-512 和逐字节比对。Windows 客户端从 2.1.1 升级时报告的差分数据量为 16.72 MiB，与重建结果一致，未回退到 804.41 MiB 的全量下载。除特别标明外，均从 2.1.1 升级。下表分列增量数据及索引开销，未计入请求头和重试流量。Linux 的索引内嵌于 AppImage。

| 升至 2.1.2 的通道 | 增量数据 MiB | 含新索引 MiB | 含新旧索引 MiB | 完整包 MiB | 含新索引占比 | 单段请求数 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Mac 标准通道 | 23.28 | 24.17 | 25.07 | 895.96 | 2.70% | 173 |
| Mac 兼容通道 | 29.50 | 30.47 | 31.43 | 977.90 | 3.12% | 179 |
| Linux x64 | 19.02 | 19.93 | 19.93 | 879.46 | 2.27% | 34 |
| Linux ARM64 | 17.75 | 18.65 | 18.65 | 866.75 | 2.15% | 20 |
| Windows Dev x64 | 16.72 | 17.52 | 18.32 | 804.41 | 2.18% | 22 |
| Windows Dev x64（从 2.1.0） | 54.56 | 55.36 | 56.15 | 804.41 | 6.88% | 59 |
| Windows Dev x64（从 2.0.6） | 73.71 | 74.51 | 75.29 | 804.41 | 9.26% | 48 |
| Windows Dev x64（从 2.0.1） | 76.63 | 77.43 | 78.21 | 804.41 | 9.63% | 69 |

另用 2.0.6、2.1.0 和 2.1.1 的正式归档在本地验证了五个通道的 15 条路径。从 2.0.6 或 2.1.0 跨版本升级时，含新索引的下载量为 29.37 至 74.51 MiB。

已归档 2.1.1 的四个独立下载包及 2.1.0 的 Windows Dev 预览安装器。保留了 2.1.1 的 Windows Dev 预览安装器、原有的 14 个 Mac ZIP 和 203 个差分索引。归档后再次验证了 Windows Dev 从 2.1.0 到 2.1.2 的差分更新。

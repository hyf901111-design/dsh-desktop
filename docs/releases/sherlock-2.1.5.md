# EWork Odyssey 2.1.5

## 中文

- 小镇工作室 · 每栋住宅的二楼都有一间工作室。点击工作室，镜头会拉近到子智能体的工作台前。
- 成员同步 · 在聊天中添加、修改或移除子智能体，工作室会同步更新成员和工位。
- 悬浮头像 · 子智能体以聊天中的名字和头像出现在桌前，保留各自的配色和造型特征。
- 阁楼布置 · 楼梯连接上下两层。长桌、独立工作台和画具错落摆放，桌面布局随成员数量调整。
- 工作屏幕 · 点击工作台上的显示器，就能像在办公室和书房一样使用奥德赛。
- 房间选择 · 分开工作室和书房的点击区域，减少上下楼层之间的误点。
- 侧栏显示 · 进入电脑屏幕时，左侧栏保持可见，方便继续切换对话。
- 镜头过渡 · 调整拉近和退出屏幕时的动画，减少画面停顿和闪动。
- 住宅远景 · 其他住宅地块建好房子后，远处的房屋比例和光影与南桥住宅区保持一致。
- 小镇导览 · 升级到 2.1.5 后首次进入主界面时，小镇导览会再播放一次。点击「进入小镇」即可打开地图。

## English

- Town studios · Every home now has an upstairs studio. Select it to zoom in on your subagents at their workbenches.
- Team updates · Add, edit or remove a subagent in Chat and the studio updates its roster and workstations to match.
- Floating avatars · Each subagent floats by a desk with its name from Chat and a town-style avatar that keeps its distinctive colors and features.
- Studio layout · Stairs connect the two floors. Shared tables, individual desks and art supplies fill the loft, with a layout that adapts to your team size.
- Workstation screens · Select a monitor to use Odyssey just as you would in the office or the study.
- Room selection · The studio and study have separate click areas, making it easier to pick the right floor.
- Sidebar · The left sidebar stays in view as you enter a computer screen so you can keep switching conversations.
- Camera movement · Smoother transitions reduce pauses and flicker when zooming in and out of a screen.
- Neighborhood views · From a distance, homes built on other lots now match the scale and lighting of the homes by South Bridge.
- Town tour · The tour plays once when you first reach the home screen after upgrading to 2.1.5. Select Enter town to open the map.

## 发布验证

三端使用同一份构建提交 `dabd9a9ef239a1097d12a8d9a892b6bc3c12b9eb`。macOS 标准和兼容通道、Windows x64 Dev、Linux x64 和 ARM64 均已开放 2.1.5。五份公开更新清单与「设置 → 关于」逐条核对，中英文各 10 条。

### 小镇与工作室

已看过 2.1.4 导览的用户升级后，首次进入主界面会再看到一次小镇介绍。点击「进入小镇」可打开地图。三端使用同一配置再次启动时均未重复弹窗。Mac 另验证了新装、首次启动中断和英文界面。

Mac 和两个 Linux 架构在隔离测试组织中进入已建住宅，核对了三位子智能体的名字和悬浮形象。放大工位后进入奥德赛，左侧导航仍然可用。访客查看工作室时，系统沿用书房的访问权限，只提供子智能体标识、名字和形象。

### 差分下载

| 2.1.4 → 2.1.5 | 增量数据 MiB | 含新索引 MiB | 含新旧索引 MiB | 完整包 MiB | 含新索引占比 | 单段请求数 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Mac 标准通道 | 22.53 | 23.42 | 24.31 | 895.16 | 2.62% | 187 |
| Mac 兼容通道 | 28.37 | 29.33 | 30.29 | 977.12 | 3.00% | 197 |
| Linux x64 | 31.39 | 32.29 | 32.29 | 870.80 | 3.71% | 24 |
| Linux ARM64 | 30.87 | 31.77 | 31.77 | 866.19 | 3.67% | 17 |
| Windows Dev x64 | 29.17 | 29.97 | 30.77 | 803.92 | 3.73% | 21 |

含新索引的下载量适用于已缓存上一版安装包的设备。Linux 的新索引已包含在 AppImage 中。Mac 和 Windows 需要补取旧索引时，可参考含新旧索引一列。缓存缺失时仍可下载完整包。

本地验证了从 2.1.0 至 2.1.4 升级的 25 条路径。通过公开地址的单段 Range 请求重建五份更新包，文件内容和 SHA-512 均与本地构建一致。两份 Mac 重建包通过解压和签名检查。

Windows 11 ARM 虚拟机上的 x64 Dev 已从 2.1.4 原位升级到 2.1.5。实际差分数据为 30,587,877 字节，未触发整包下载。自动重启后显示小镇导览，原配置和快捷方式保留，再次启动未重复弹出。

### 新装与签名

Mac 标准包使用 Developer ID 签名，兼容包保留旧版签名。此次按要求跳过 Apple 公证。带下载隔离标记的公开 DMG 和应用均未通过本机 Gatekeeper 检查，浏览器下载和 Homebrew 新装可能受阻。

Windows 使用现有 Dev 预览通道和签名更新清单，安装器与主程序均无 Authenticode 签名。Windows 正式通道仍未启用。

[Homebrew Cask](https://github.com/awake-ai-lab/homebrew-tap/commit/8e23a208a94ce684d8aaa1418d52a03a31c231bd) 已更新至 2.1.5，公开文件及 Homebrew 解析结果均与安装包一致。DMG 的 SHA-256 为 `a7f877b9539c521d635cab13520da8ca7a9df0eb83888b8e06d65e8babafb227`。

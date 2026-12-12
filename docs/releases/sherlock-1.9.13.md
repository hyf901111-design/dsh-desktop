# EWork Odyssey 1.9.13

## 中文

- 侧栏拖动 · 从图标栏右缘向右拖即可展开，向左拖即可收起。按住时宽度跟随指针，松手吸附到图标栏或完整侧栏。
- 拖动过渡 · 图标与展开内容随拖动渐变。中途反向拖动也能从当前位置接着走。
- 收起布局 · 搜索排在图标栏首行，顶部留白经过调整。两种状态都隐藏了顶部的展开和收起按钮。
- 知识库 · 调整分类数量与新建文件夹加号的对齐。

## English

- Sidebar resizing · Drag the right edge of the icon rail to expand it, or drag left to collapse it. The sidebar follows the pointer and snaps to the rail or full sidebar when released.
- Drag transitions · Icons and sidebar content fade as you drag. Reversing direction continues the transition from the current position.
- Collapsed layout · Search now occupies the first row of the icon rail with adjusted top spacing. The expand and collapse buttons are hidden at the top in both layouts.
- Knowledge library · Category counts and the add-folder button now line up.

## 发布范围

三个客户端使用同一构建提交 `e381d107749324b5a51750eda7cf6e87245594db`。

- macOS Apple Silicon 完成 DMG 实装和中英文「关于」检查。应用和 DMG 通过 Developer ID 签名校验，按本次发布要求跳过 Apple 公证。兼容 ZIP 验证了旧签名、应用标识、Squirrel 组件、用户数据迁移及与 DSH Desktop 同时运行。 [下载 DMG](https://updates.evanarts.com/releases/v1.9.13/sherlock-mac-arm64.dmg)
- Linux x64 在 UOS 安装 Debian 包，验证 AppImage 包装器和最终包内 AppRun，并核验界面、聊天与窗口控件。 [下载 AppImage](https://updates.evanarts.com/releases/v1.9.13/sherlock-linux-x64.AppImage) · [下载 Debian 包](https://updates.evanarts.com/releases/v1.9.13/sherlock-linux-x64.deb)
- Windows Dev x64 从 1.9.12 原位安装到 1.9.13，保留安装路径、用户数据和快捷方式，并检查中英文「关于」。安装器和主程序的 Authenticode 状态均为 `NotSigned`，公开更新清单通过 Ed25519 验签。 [下载 Windows Dev](https://updates.evanarts.com/preview/windows/releases/v1.9.13/sherlock-dev-windows-x64-setup.exe) · [构建与实装验收](https://github.com/awake-ai-lab/EWork-Odyssey-Desktop/actions/runs/48956756352)
- 通过 142 项发布与侧栏聚焦测试、56 项知识库界面回归及 TypeScript 类型检查。侧栏在明暗主题下的 12 个拖动用例全部通过。三端安装验收使用本地模拟服务检查两种模型的工作模式路由。

## 公开更新校验

公开更新源已核验 1.9.13 版本、中英文更新日志、缓存策略、单段 Range、安装包长度和 SHA-512。使用 1.9.12 安装包和公开差分资源重组，四组 SHA-512 均与 1.9.13 构建收据一致。

| 1.9.12 → 1.9.13 | 差分字节 | 整包字节 | 差分比例 | Range 请求 |
| --- | ---: | ---: | ---: | ---: |
| macOS 标准通道 | 82,660,674 | 918,210,829 | 9.0% | 268 |
| macOS 兼容通道 | 133,787,191 | 1,004,627,986 | 13.3% | 435 |
| Linux AppImage | 20,452,837 | 903,462,506 | 2.3% | 26 |
| Windows Dev | 31,981,091 | 823,348,380 | 3.9% | 43 |

- Homebrew Cask 已同步到 1.9.13，DMG SHA-256 为 `9af0c7e56276443be5884984924aba58603a32708b91697b9a588549a2f226bd`。 [Tap 提交](https://github.com/awake-ai-lab/homebrew-tap/commit/1f69728c82725dada8c6d4e8ddc63d818e1c39f0)
- 已精确清理最早可清理的 1.9.12 版本安装对象 6 个，保留 3 个差分索引，并核对删除项返回 404、索引返回 200。

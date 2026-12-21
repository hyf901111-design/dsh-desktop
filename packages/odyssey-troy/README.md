# 保卫特洛伊

客户端自带的三章战役游戏。初版源文件取自 odyssey-beacon 的 f7fb6d348737d55dc02f66f5800012fdb6484e58，对应应用工坊的第 8 版。初次集成时生成的 HTML 与原版逐字节相同。

- 战役依次为「兵临城下」「夜袭特洛伊」「城破之夜」。章节显示顺序与存档分离。三关沿用原存档编号 0、1、4，第一、三章保留原防守难度，第二章在木马广场随机生成夜袭路线。旧链接 #chapter=5 仍会进入终章。
- 修改本目录的 src、art 和 vendor。第三方库、字体和改编内容的许可见 vendor/LICENSE-*.txt，构建时一起写入离线页面。
- scripts/build-odyssey-troy.mjs 按文件名顺序装配游戏。Electron Vite 生成 out/main/odyssey-troy.html，三个平台在打包后校验内容。
- 保持 src/shared/builtin-workspace-apps.ts 中的原应用 ID 不变。中间工作区运行游戏，右侧会话通过已发布应用的观察和操作接口控制实时按钮。通关标记和声音设置按账号保存在已发布应用数据中。
- 改动界面后运行 test/app-factory-multiapp-browser.test.ts 中的 built-in Troy 场景，确认游戏内按钮仍可由会话读取和操作。

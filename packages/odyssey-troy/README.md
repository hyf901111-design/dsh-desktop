# 保卫特洛伊

客户端自带的两章战役游戏。初版源文件取自 odyssey-beacon 的 f7fb6d348737d55dc02f66f5800012fdb6484e58，对应应用工坊的第 8 版。初次集成时生成的 HTML 与原版逐字节相同。

- 第一章「夜袭特洛伊」为奥德修斯阵营，四人潜入城中。城门和街巷每局重新布局，夜间的观星台、水庭与船匠工坊可以穿行或藏身，零星居民会陆续归家。哨长、路障和门楼前的关卡随地形变化，玩家可安排潜袭、绕行或设伏。开启关卡和城门都需要多人配合。第二章「守卫特洛伊」为特洛伊城邦阵营，守卫王宫。希腊军从同一座斯开亚门进城，在广场分成三路。每局轮换街区布局。通关标记沿用原来的 1 和 4，移除的章节不会授予新星。链接 #chapter=1 进入夜袭，#chapter=2 进入守城，旧链接 #chapter=3 和 #chapter=5 仍会进入守城。
- 修改本目录的 src、art 和 vendor。第三方库、字体和改编内容的许可见 vendor/LICENSE-*.txt，构建时一起写入离线页面。
- scripts/build-odyssey-troy.mjs 按文件名顺序装配游戏。Electron Vite 生成 out/main/odyssey-troy.html，三个平台在打包后校验内容。
- 保持 src/shared/builtin-workspace-apps.ts 中的原应用 ID 不变。中间工作区运行游戏，右侧会话通过已发布应用的观察和操作接口控制实时按钮。通关标记和声音设置按账号保存在已发布应用数据中。
- 改动界面后运行 test/app-factory-multiapp-browser.test.ts 中的 built-in Troy 场景，确认游戏内按钮仍可由会话读取和操作。

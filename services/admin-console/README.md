# EWork Odyssey 管理控制台

管理台提供线上独立管理员登录，以及保留的本机运维入口，均连接现有 `sherlock-accounts` Cloudflare D1 生产数据库。普通客户端账号不能登录管理后台。

## 线上入口

访问 `https://admin.evanarts.com`，使用独立管理员账号登录。默认初始管理员用户名为 `admin`，随机初始密码保存于本机权限0600文件 `~/Library/Application Support/EWork Odyssey Admin/online/管理员登录信息.txt`，不打印到终端、不提交到Git。建议登录后点击左下角「修改密码」设置自己的密码；其他电脑直接用此地址及管理员账号登录，无需安装客户端或登录Cloudflare。

2026-11-10 已部署并完成HTTPS、独立登录、未登录阻断、CSRF和安全退出验收；详见[部署与验收记录](../../docs/admin-online-deployment-20261110.md)。

管理员身份与客户端账号/会话使用不同数据表。会话8小时到期；修改管理员密码会撤销所有电脑上的管理员会话。支持安全退出、Origin/CSRF校验、IP与用户名维度登录限流，所有管理员变更与登录退出都有审计。没有公开的管理员注册或初始化接口。

部署/维护：

```bash
npm run admin:build
npm run test:admin:online
npm run admin:online:check
npm run admin:online:provision  # 仅首次初始化；已有管理员不会重置
npx wrangler d1 migrations apply sherlock-accounts --remote --config services/admin-console/wrangler.jsonc
# 先提交并确保源码干净
npm run admin:online:deploy
```

部署工具核对固定账号、数据库、Worker名称和域名；Worker直接使用D1绑定，不需要把Cloudflare账户令牌部署到线上。CSRF私密密钥通过Worker Secret配置，缺少配置时管理API关闭。

页面保留旧数据进行后台刷新，按钮在请求期间显示加载并防止重复提交；失败支持重试，复制/下载有独立结果提示，操作反馈显示在最上层弹窗内。会话到期会清理敏感界面，旧请求不能跨会话恢复一次性密码或继续下载CSV。

## 本机启动

在当前功能 worktree 根目录运行：

```bash
npm run admin:build
npm run admin:migrate  # 首次安装；只增加管理数据表、索引和触发器
npm run admin
```

也可双击本目录的 `open.command`。默认监听 `http://127.0.0.1:4318`，启动后自动打开默认浏览器。关闭终端会停止后台；终端中 Ctrl+C 停止。不要绑定到 0.0.0.0 或用隧道公开此入口。重新启动会更换管理凭据。

已启动期间再次打开：双击 `~/Library/Application Support/EWork Odyssey Admin/production/open-admin.html`。此私有文件权限为 0600，含仅在当前进程 8 小时内有效的启动凭据。可以在同一电脑的其他浏览器重新换取管理会话；正常导航后地址栏移除凭据。不要转发该文件。页面会话到期后重启服务。

依赖当前电脑已登录的 Wrangler；若未登录，先运行 `npx wrangler login`。凭据只由 Node 服务读取，不传入前端、不打印到终端。启动时固定核对项目配置内的 Cloudflare 账号和 D1 库身份。OAuth 过期时借助 Wrangler 正常刷新；不能刷新时显示连接错误。

## 功能

- **用户管理**：搜索用户名、用户 ID 和协作公开 ID；状态筛选、分页、CSV 导出；查看注册、登录和云端活动时间、有效会话、用量及协作关系。
- **组织管理**支持创建、改名和删除易沟通组织，按用户名或 ID 搜索并添加正常账号，或移除组织成员。每个账号属于至多一个组织。移除成员或删除组织会撤销对应的组织沟通权限。所有变更均写入操作记录。使用前需对共享账号 D1 应用 `0010_yigoutong.sql`。
- **AI 额度**：在用户详情查看 5 小时及本周的额度、已用、预留和恢复时间。调整时填入整数 AFP 上限，留空使用自动分配，填 0 停用该窗口，也可以暂停此用户的 AI 额度。云端用量显示服务端总池。
- **账号操作**：重置为强随机密码并撤销所有会话；强制退出；停用/恢复；清除用户名维度的登录失败限制。管理操作要求填写原因。新密码只返回一次，用户可在客户端修改密码。
- **邀请码**：批量生成、备注、1–365 天有效期、1–10000 次可用次数；停用/恢复、查看核销用户。明文只在首次成功创建时展示，可手动复制或下载。恢复过期/耗尽的码不会重新获得使用额度。
- **云端用量**：7/30/90 天请求总数、成功、失败、未完成，按日趋势、能力分布和用户排行。只统计当前服务实际记录的云端能力，不表示费用或个人模型用量。
- **协作概览**：研究板、有效成员关系、待处理邀请的只读元数据。
- **操作记录**：操作者（当前 OS 用户）、动作、目标、原因及幂等 ID。审计与写操作在同一 D1 batch 事务内提交，不保存秘密明文。

### 客户端版本

用户列表显示该账号最近一次成功登录、注册或校验会话时上报的版本。升级后的客户端启动并校验已有会话即可更新记录。尚无版本记录的账号显示「未上报」。部署前先对共享 D1 应用 `0009_account_client_versions.sql`，并部署支持写入版本的账号 Worker。

### AI 额度池

迁移 `0005_ai_quota.sql` 初始化 90 万 AFP 的内部月池和北京时间账期。周池和 5 小时池使用各自配置的团队上限，月池另行限制总消耗。5 小时窗口从首次预留开始。注册、停用、恢复和额度设置变更在 D1 内标记名单版本，下一次额度读取或预留会重分窗口余量。已结算和在途记录继续计入预算。

额度账本、用户资格和审计使用现有 D1。额度预留与扣减按版本串行提交，能识别重试和未确认的扣费；跨月的未确认预留继续占用额度。后续模型网关可调用 `services/accounts/ai-quota.js` 的 `reserve` / `settle`。当前额度是 EWork 内部配置，已用量来自该账本，火山套餐额度与账单需在接入模型时单独核验。

## 登录与在线状态的含义

现有客户端会话固定为 30 天，原表只有到期时间。因此「最近登录」按 `expires_at - 30天` 推算并明确标注，不能视为独立登录审计。迁移保留当前会话的推算时间；删除会话时保存该时间，后续查看时结合现存会话取最新值。迁移前已退出、且已删除的历史会话无法恢复。

没有心跳数据，因此不展示「实时在线」。有效会话表示尚未到期且账号正常；「近期云端活跃」表示 15 分钟内有云端服务请求。迁移从既有用量事件初始化最近活动，并通过新增用量记录触发器持续更新。

没有给 sessions 的插入加写入触发器，因为原登录接口检查 `meta.changes === 1`，触发器附加写入会破坏此兼容约定。新增迁移不需要客户端更新，也没有部署或替换账号 Worker。

## 安全与范围

服务仅监听 loopback；校验准确 Host、同源 Origin、浏览器跨站标记、HttpOnly/SameSite=Strict Cookie、CSRF，以及管理会话 8 小时有效期。固定参数化 SQL，不提供任意 SQL 接口。静态页面允许普通顶层打开，敏感 API 阻断跨站访问；CSP 禁止外部资源和嵌入。

线上管理台使用独立Worker、HTTPS自定义域名与独立管理员身份；本机入口仍只监听loopback。不会读取用户本地对话、文件或模型密钥；协作页面也不读取研究正文。不提供删除用户或研究板的操作。

## 验证

手工验收浏览器必须跟随真实窗口大小，使用 `browser-check.config.json` 中的 `viewport: null`；不要把 `page.setViewportSize` / CLI `resize` 设置的固定模拟视口留给用户。浏览器原生窗口实际高度可能小于模拟高度，导致页面底部和侧栏控件落在可见区域外。测试不同尺寸时改变原生窗口尺寸，并在交付前确认 `page.viewportSize() === null`、底部分页与说明可见、侧栏账号操作可见。按钮颜色验证需要等待悬停过渡结束，并检查浅/深色下默认、悬停、按下、键盘焦点、禁用及加载状态。

```bash
npm run test:admin
npm run test:admin:online
node scripts/test-admin-ai-quota.mjs
node scripts/test-fund-data-worker.mjs
npm run admin:build
```

`npm run admin:local` 启动 4319 端口的真实本地 D1 合成数据验证环境，绝不连接生产库。退出进程会丢弃合成数据。浏览器写操作只在此环境验证；生产只进行读取核对。

2026-11-10 已验证生产接入：16 个账号、6 个有效会话、41 条历史邀请码、5 个研究板。新增迁移 `0003_admin_console.sql` 已记录到生产 `d1_migrations`，没有更改现有用户的密码或停用状态。此数字只代表当时快照。

接口依据：[Cloudflare D1 查询 API](https://developers.cloudflare.com/api/resources/d1/subresources/database/methods/query/)。界面沿用 `src/preload/figma-settings.css` 的灰阶语义色、Noto Sans SC、7–16px 圆角，并复用客户端 SVG Logo 和字体资源。

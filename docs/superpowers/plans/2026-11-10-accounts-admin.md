# 账号管理后台实施计划

> 执行方式：在当前会话逐项实施；遵守用户不频繁确认、只做聚焦验证的要求。

**Goal:** 提供可直接管理现有注册账号的本机浏览器管理台。
**Architecture:** React + Vite，Node loopback server，参数化 D1 API adapter；独立新增迁移记录登录、活动及审计。
**Tech Stack:** Node 22、React 18、Vite、Cloudflare D1、Miniflare。
**Spec:** `docs/superpowers/specs/2026-11-10-accounts-admin-design.md`

## Global Constraints

- 固定核实的Cloudflare账户和sherlock-accounts库；Cloudflare令牌只在服务端读取。
- 不造历史登录时间，不把有效会话当在线，不接入本地用户内容。
- 密码/邀请码仅成功生成时返回一次；不记录明文。
- 只做直接相关验证；不构建共享客户端，不自动合并或推送。

## Review Focus

- 跨站网页不能读取或更改管理数据；Host/Origin/会话/CSRF必须校验。
- 重置密码/停用后旧令牌立即失效；恢复不复活旧会话。
- 邀请码核销仍由原触发器保护，过期或耗尽不能恢复可用。
- 写操作与审计同事务，重试同幂等ID不会重复产生邀请码。
- 旧记录缺失时间、空数据、失败和切换详情时无陈旧或虚假显示。

### Task 1: 数据与管理接口

Files: `services/accounts/migrations/0003_admin_console.sql`, `services/accounts/auth.js`, `services/admin-console/{repository,api}.mjs`, `scripts/test-admin-console.mjs`。
- [ ] 写真实本地D1聚焦验证，确认接口不存在时失败。
- [ ] 迁移提供活动、登录、邀请码元数据及审计；复用原密码hash。
- [ ] 实现列表/详情/邀请码/用量/协作/审计及受校验的管理操作。
- [ ] 验证原登录、重置、撤销、停用恢复、邀请码核销及事务回滚，中文提交。

### Task 2: 本机安全入口与真实数据接入

Files: `services/admin-console/{server,cloudflare}.mjs`, `scripts/start-admin-console.mjs`。
- [ ] 实现参数化D1查询/batch、Wrangler凭据读取与过期刷新、目标数据库归属校验。
- [ ] 实现loopback、一次性bootstrap、HttpOnly cookie、Origin/CSRF、静态文件约束及受控错误。
- [ ] 验证跨站/错误Host/缺失凭据阻断，本地及远端只读查询，中文提交。

### Task 3: 管理界面与交付

Files: `services/admin-console/ui/*`, `services/admin-console/vite.config.mjs`, `services/admin-console/README.md`, `package.json`。
- [ ] 按设计实现导航、指标、用户表、详情抽屉、确认框和一次性秘密展示。
- [ ] 实现邀请码生成与列表、用量/协作/审计、筛选分页、CSV导出与错误/空状态。
- [ ] 构建前端、浏览器验证关键操作及窄屏、核对生产只读数据。
- [ ] 应用已验证的新增迁移，后台保持运行，完成本地提交及交接卡。

# 线上管理台部署与验收 · 2026-11-10

- 访问入口：<https://admin.evanarts.com>
- Cloudflare Worker：`ework-odyssey-admin`，绑定已核实的 `sherlock-accounts` D1；`workers.dev` 和预览URL均关闭。
- 实现源码提交：`80b60a139`，独立管理员认证及按钮状态修复均来自该提交；没有修改桌面客户端版本、公开更新源或既有账号Worker。
- Worker上传版本：`e16d6cae-96bb-4810-9397-be3883b73220`；私密配置完成后的当前部署版本：`a92a7dcc-0b58-4ae9-a9db-70fd8b5a1fdf`。
- 生产新增迁移：`0004_admin_auth.sql` 已应用并登记。管理员使用独立表，不进入客户端注册用户列表。
- 初始管理员用户名为 `admin`；随机初始密码只写本机 `~/Library/Application Support/EWork Odyssey Admin/online/管理员登录信息.txt`（0600）。Worker CSRF密钥只在本机0600文件与Worker Secret保存，未输出或提交明文。

## 已完成验证

1. `npm run test:admin:online`：真实本地workerd/D1验证独立登录、客户端令牌隔离、Secure/HttpOnly/SameSite Cookie、Origin和CSRF、持久限流、改密撤销全部设备及退出失效。
2. `npm run test:admin`：原管理Repository/API和loopback入口的直接相关验证通过。
3. `npm run admin:build`、`npm run admin:online:check`：前端生产构建及Worker打包检查通过。
4. 本地Playwright 1440×1000 / 390×844：登录、退出、刷新保留表格、加载期间禁用提交/关闭/取消/字段、失败幂等重试、CSV导出、复制失败恢复、邀请码生成与下载反馈、dialog内可见的成功提示通过。
5. 本地异步故障验证：5秒模拟会话到期清除一次性码；晚到重置响应不在新会话弹回；签出后晚到CSV响应不下载；旧context不覆盖新CSRF；模式探测503可重试恢复线上登录。
6. 公开HTTPS入口200、HSTS；匿名及客户端Bearer访问管理API均401；独立管理员登录成功；缺失CSRF与跨站写入均403；退出后旧会话401。
7. 生产浏览器验证用户详情、刷新反馈、邀请码、云端用量、协作、审计及安全退出。验收时现有注册账号16、有效会话6、邀请码41、研究板5。生产没有重置客户端用户密码、停用/恢复客户端用户或生成邀请码。

独立审查发现的会话到期清理、旧异步响应跨会话回写、模式探测错误回退三类问题已修复并复核，无剩余阻断问题。未运行全功能测试。

Cloudflare区域自动注入的外部统计beacon被管理台的严格CSP阻止；该统计脚本不是管理功能依赖。页面首次未登录时的context 401属于预期认证响应；没有放宽脚本来源规则。

截图在本次聊天的可视化目录：`admin-online-login.png`、`admin-online-users.png`、`admin-feedback-toast.png`。这些是浏览器证据，不代表重新构建或接受桌面客户端。

## 滚动与按钮样式修复

用户截图再次指出底部不可达和主按钮状态失真。本轮测得旧验收浏览器的模拟视口为1440×1000，而原生窗口为1493×873（真实内容区1493×786）。固定模拟高度使页面底部超出实际可见区；已替换为 `viewport:null` 的原生窗口，并关闭旧模拟视口窗口。新配置保存于 `services/admin-console/browser-check.config.json`。

按钮问题在生产复现：enabled主按钮悬停过渡结束后背景变为 `rgba(0,0,0,.055)`，前景仍为白色。通用hover规则覆盖了变体背景。源码提交 `8f0f3b14a` 改为primary/danger各自的默认、hover、active、disabled、busy配色，并补齐图标/账号操作状态及短窗口侧栏独立滚动。

已通过原生窗口1493×873、1024×768、900×600的用户/邀请码列表底部、底部说明和下一页/上一页验证；900×500验证侧栏底部操作可达。浅/深主题下主按钮与危险操作按钮各状态、文字对比度和键盘焦点均通过。检查悬停时等待CSS过渡完成，避免把过渡起始帧误判为通过。

修复已部署，当前线上版本 `f47dd663-a8d1-4cbe-837c-edf479872f3b`；线上1493×873及900×600复验通过。所有表单均取消，生产未提交用户管理写操作。浏览器验收临时请求拦截已撤销，交付窗口保持随实际尺寸自适应。构建和Worker dry-run通过；本次为CSS和验收配置修改，没有运行全功能测试。

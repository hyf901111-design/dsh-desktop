# 易沟通 Cloudflare 服务

客户端调用 `updates.evanarts.com/v1/messaging/*`，复用 EWork 账号及会话验证。管理后台把一个账号分配到一个组织，Worker 在读取联系人、创建群组、投递与获取附件时校验当前组织成员关系。

- **跨组织联系人。** 两个仍有有效组织成员关系的账号可通过 10 位公开用户 ID 精确查找。任一方确认添加后，两人可以互发私聊和附件。组织通讯录、群组和群附件仍按原有权限校验。组织成员关系变更后，需要重新添加对方。
- **本机历史。** 每个 EWork 账号使用独立 SQLite，保存消息、附件、未读、草稿和待发队列。收件端写入本机后才确认。确认绑定到账号，另一台设备登录同一账号不会同步已确认的历史。
- **云端投递。** D1 暂存未确认的消息，私有 R2 暂存附件。离线投递最长 7 天，未发送附件暂存 24 小时。最后一个收件人确认后即清除正文，定时任务回收过期记录和无待领用的附件。
- **投递状态。** “发送”表示消息已入队或已被服务端接收。客户端重试沿用原消息 ID，不是已读回执。

## 本地验收

```bash
node scripts/test-messaging-worker.mjs
node scripts/start-native-acceptance-services.mjs --messaging
```

第二条命令建立合成账号及组织，可使用本地测试手册中的独立客户端目录和 `--sherlock-local-acceptance-origin` 联调。管理后台沿用其部署分支和验收流程。

## 上线依赖

部署 Worker 前，先对账号 D1 按编号应用尚未执行的迁移，包括 `0010_yigoutong.sql` 和 `0012_yigoutong_external_contacts.sql`。Worker 需绑定私有 `sherlock-messaging-attachments` R2 桶以及 `MESSAGING_WRITE_LIMITER`。R2 保持无公开域名，可设置 9 天生命周期作为回收补充。部署后使用两个组织中的验收账号验证添加、双向投递、附件、群组隔离及成员关系变更后的权限。

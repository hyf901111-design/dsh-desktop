# EWork Odyssey 1.9.6

## 中文

- 聊天记录跨设备同步 · 在不同设备登录同一 EWork 账号，即可查看已同步的聊天记录和附件。旧设备升级后登录，会逐步补传仍保存在本机的历史。
- 删除会话同步到云端 · 删除会话时，同时删除当前账号对应的云端聊天记录，包括尚未在本机下载的消息。其他设备同步后会清除这段历史，之后收到的新消息照常显示。
- 关于 · 补齐 1.9.5 的中英文更新日志。

## English

- Cross-device chat history · Sign in to the same EWork account on another device to see synced messages and attachments. After updating and signing in on your previous device, it will gradually upload the history still available there.
- Cloud deletion for conversations · Deleting a conversation also removes its cloud history for your account, including messages that this device has not downloaded. Your other devices clear that history when they sync. New messages still appear.
- About · Added the missing Chinese and English release notes for 1.9.5.

## 发布范围

本版本接入 EWork 账号的聊天历史同步与会话删除。

## 云端部署

2026-12-09 已部署聊天服务并应用账号历史迁移 `0025_yigoutong_account_history.sql`。生产验收覆盖同账号双会话读取、账号隔离、附件恢复、整段会话删除、阻止旧缓存回传，以及删除后的新消息。验收使用隔离的合成账号，测试数据已清理。

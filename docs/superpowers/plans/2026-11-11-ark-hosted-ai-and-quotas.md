# EWork Odyssey 内置 AI 与用户额度预研

2026 年 11 月 11 日 · 火山方舟 `ai-match` · 管理后台与客户端实施计划

已登录用户在原有模型菜单中选择内置模型，直接在对话里生成图片、搜索、查数据或进行语音对话。EWork 在 Cloudflare 统一鉴权、调用和结算，客户端只显示 5 小时和本周的额度。

## 套餐现状与可用路径

控制台「我的席位」显示 **Agent Plan Team Max，¥3,000/月/席位**。本期从 11 月 11 日 08:57 到 12 月 11 日 23:59（北京时间），页面显示 5 小时用量为 0、周与月用量均为 0.001 AFP。「团队共享包」区域提示联系企业管理员获取共享包。生产账号库只读统计为 **16 个注册、15 个启用、1 个停用**。启用数用于测算，实际配额资格按选定服务的授权范围确定。 [当前套餐控制台](https://console.volcengine.com/ark/region:cn-beijing/subscription/agent-plan-enterprise?projectName=ai-match&tab=subscription) · [企业版套餐概览](https://docs.volcengine.com/docs/ark/agent-plan-enterprise-plan-overview?lang=zh)

| 火山限额 | Team Max 单席位 | 适用口径 |
| --- | ---: | --- |
| 订阅月 | 1,000,000 AFP | 套餐总池，按实际订阅账期 |
| 周 | 350,000 AFP | 文本和向量化，周一 00:00 刷新 |
| 5 小时 | 100,000 AFP | 文本和向量化，从首次请求起算周期 |
| 日 | 500,000 AFP | 生图、视频、语音和 Harness 按对应日限额校验 |

AFP 是火山的用量单位，抵扣取决于模型、能力和计费项。运行时以供应商返回的窗口起止、限额和实际抵扣为准。 [企业版套餐概览](https://docs.volcengine.com/docs/ark/agent-plan-enterprise-plan-overview?lang=zh) · [席位 AFP 用量 API](https://docs.volcengine.com/docs/ark/get-seat-afp-usage-api?lang=zh)

**现有席位可用于获准场景下的席位本人试用。** 套餐条款第 2.8、2.9 条将席位凭证和访问权限定给获授权人员，并限制经代理向其他人提供调用。要用这份席位权益覆盖 EWork 注册用户，需火山书面许可，范围须覆盖 EWork 终端用户、Cloudflare 代理和实际启用的模型、Harness。模型协议兼容与用户授权分别核验。 [订阅套餐服务专用条款](https://ark.volcengine.com/region:cn-beijing/docs/subscription-package-service-terms-conditions) · [企业版兼容工具接入](https://docs.volcengine.com/docs/ark/agent-plan-enterprise-other-tools?lang=zh)

| 使用范围 | 接入路径 | 计费 |
| --- | --- | --- |
| 当前有席位的本人 | 在明确获准的 AI 工具和调用方式下验证。服务端凭证与该席位身份绑定。 | 现有 Team Max 席位的 AFP |
| 企业授权团队成员 | 火山另有 Team 共享包。确认成员范围及 Worker 调用方式后，可用官方共享池和 EWork 的人均额度。 | 公示价 ¥5,000/月，250 万 AFP，仅供应商月限额，系数另表 |
| EWork 注册用户 | 优先规划火山面向应用的标准 API。按能力开通有应用使用权的模型、搜索、数据和语音服务，配置独立项目及预算。 | 独立计费，可用 ¥3,000/月作预算测算起点 |

标准 API 的示例用量可按 Seed 2.1 lite 纯文本价格测算。4,000 输入和 1,000 输出 token 约 ¥0.0059，15 人每人每天 20 次、30 天约 ¥53.10。这个假设只涵盖固定上下文的单次文本调用，工具、多轮长上下文、媒体与存储需另行测量。 [共享包指南](https://console.volcengine.com/ark/region:cn-beijing/docs/agent-plan-enterprise-shared-package-guide) · [方舟平台专用条款](https://console.volcengine.com/ark/region:cn-beijing/docs/volcengine-ark-platform-terms) · [标准 API 模型价格](https://docs.volcengine.com/docs/ark/model-pricing?lang=zh&redirect=1)

## 能力接入

下表说明火山文档中可用的套餐接口和 EWork 的接入点。实际启用以对应服务许可、项目开通状态、最小请求的端到端结果和账单归因为准。标准 API 路径使用各服务独立的应用凭证和价格表。 [企业版接入文档](https://docs.volcengine.com/docs/ark/agent-plan-enterprise-docs?lang=zh) · [Harness 专用条款](https://docs.volcengine.com/docs/ark/harness-rules?lang=zh)

| 用户操作 | EWork 接入计划 |
| --- | --- |
| 普通对话、切换模型 | 登录后由 Worker 返回可用模型目录。第一批用一个支持流式和工具调用的均衡模型做默认，例如 Seed 2.1 lite，验证后分批加入豆包、DeepSeek、Kimi、GLM。目录记录准确模型 ID、上下文上限、图片输入、工具调用和费率版本。套餐兼容 OpenAI / Anthropic，语言模型优先适配 Chat Completions SSE。11 月 4 日的单用户客户端记录曾跑通 DeepSeek V4.1 Flash，套餐 `/models` 发现返回 404，本轮沿用服务端维护目录的设计。 [兼容工具接入](https://docs.volcengine.com/docs/ark/agent-plan-enterprise-other-tools?lang=zh) |
| 生成图片 | Agent 从用户意图发出 `image_generate` 工具调用，Worker 路由 Seedream Flash 或 Pro，初始单次一张、限制分辨率及参考图。复用对话里的进度和附件交付，网关校验输出媒体并按实际生成张数结算。 [视觉模型接入](https://docs.volcengine.com/docs/ark/agent-plan-enterprise-visual-models?lang=zh) |
| 联网找资料 | Agent 调用豆包搜索，返回可引用的标题、链接和发布时间。走供应商支持的 HTTP 或 MCP 接入，并核对套餐抵扣。每个火山主账号每自然月共享 500 次免费搜索，预算按有费的上限预留，确认免费后冲回差额。 [企业版豆包搜索](https://docs.volcengine.com/docs/ark/agent-plan-enterprise-search?lang=zh) |
| 查结构化专业数据 | 由只读工具调用 Datapro 的 HTTP MCP，按场景选择获授权的数据集，用于金融、宏观、工商等查询。返回值包含来源、日期和口径。先验证 MCP 的可用工具、子查询和费用上限，以及数据展示和分发权限。 [企业版专业数据集](https://docs.volcengine.com/docs/ark/agent-plan-enterprise-datapro?lang=zh) · [高质量数据集服务条款](https://docs.volcengine.com/docs/Highqualitydataset/Specialtermsforhigh-qualitydatasetservices?lang=zh) |
| 跨设备记忆 | 用企业版 OpenViking Context 的 User 或数据空间映射 EWork 账号，检索及写入凭证由 Worker 管理。沿用客户端记忆设置和查看、删除入口。首次同步说明上传范围，按用户保存确认后的记忆。库、文件规模、持续时间和关联模型用量需要独立核算，先验证删除和账号隔离。 [Agent 记忆](https://docs.volcengine.com/docs/ark/agent-plan-enterprise-openviking-memory?lang=zh) · [库、空间与用户](https://docs.volcengine.com/docs/vector_database_vikingdb/Databasesspaceandusers?lang=en) · [OpenViking 计费](https://docs.volcengine.com/docs/vector-database-vikingdb/billing-instructions?lang=en) |
| 语音对话 | 语音入口串接 ASR 转写、对话模型和 TTS 播放。先验证短段录音和播报，再做双向 WebSocket、打断与流式回放。按服务端实际音频时长及合成字符数扣额度，单次语音会话设时长上限。 [企业版语音模型](https://docs.volcengine.com/docs/ark/agent-plan-enterprise-voice-model?lang=zh) |

对话优先使用当前选择的模型及其工具调用能力。模型可提出动作，Worker 根据用户资格、模型能力、参数和剩余额度决定是否执行。各能力固定上游地址和调用协议。首版给每个用户并行两条文本流、一个媒体或语音任务，按试点结果调整。视频和独立向量化排在表内能力验收之后。 [企业版可用模型](https://docs.volcengine.com/docs/ark/agent-plan-enterprise-plan-overview?lang=zh)

## Cloudflare 与代码落点

```mermaid
flowchart LR
    Client["EWork 客户端与工具"] -->|"EWork 会话"| Gateway["托管 AI Worker"]
    Gateway -->|"核验会话、账号状态"| Accounts["现有账号 D1"]
    Gateway -->|"原子预留、结算"| Ledger["预算池 Durable Object"]
    Gateway -->|"服务端凭证"| Provider["获准的模型与工具接口"]
    Admin["管理后台"] -->|"服务绑定"| Gateway
    Gateway -->|"脱敏用量投影"| Reports["D1 用量报表"]
```

- **鉴权与密钥**。复用 `services/accounts/auth.js` 的 `authenticate` 和 `src/main/account-service.ts` 的会话与退出逻辑。Worker 从真实会话解析用户 ID，账号停用、会话撤销或模型资格失效时阻断新调用。客户端主进程发往固定网关，渲染进程只接收模型目录、余额与流式事件。火山推理 Key、用量查询的受限 AK/SK 和记忆凭证分别由 Cloudflare Secrets 管理。固定每类请求的上游和参数，日志只记录能力、成本、请求标识、状态及必要的时间信息。 [Cloudflare Secrets](https://developers.cloudflare.com/workers/configuration/secrets/)
- **同一份用量账**。每个获准共享的预算池使用一个带 SQLite 的 Durable Object，原子完成检查、预留、结算和名单变更。D1 保存账号资格、审计与报表投影，管理操作通过服务绑定由额度服务生效。现有 `usage_events` 可继续提供调用统计，额度以交易账本为准。 [Durable Object SQLite 存储](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/)
- **客户端复用**。通过当前模型运行时和菜单加入托管提供方。现有 `packages/dsh-research-task-runtime/image-generation-tool.js` 支持注入图片 provider，`packages/dsh-web-search-session-model` 是当前搜索接入点，`packages/dsh-fund-research-runtime/hosted-provider.js` 提供已登录云端查数的参考。语音复用 `src/main/state/research-voice.ts` 对应的界面和取消流程，记忆复用 `src/main/memory`。模型目录变更、账号切换与流式取消在现有入口做验收。
- **管理后台**。在 `services/admin-console/ui/Users.jsx` 用户详情加入「AI 额度」，在云端用量增加池级运行状态。延用 `services/admin-console/api.mjs`、独立管理员会话、CSRF 与审计。管理员可预览平分结果、暂停单人使用、设置单人或能力上限，以及查看操作前后受影响的可用量。降低某人的上限后，释放的未用额度参与后续分配。提高上限仍受该次分配份额和总池约束。

首期接口在 `/v1/hosted-ai/` 下提供 `catalog`、`quota` 和流式 `chat`。额度响应返回两个窗口的 `used`、`reserved`、`remaining`、`resetAt`。达到上限时返回 429 和具体窗口，失去资格时返回 403。管理台从现有 `/api/users/:id` 读取单人摘要，经独立的 `/api/users/:id/ai-quota` 提交变更，沿用幂等操作 ID 与原因字段。后续能力各有类型化入口，共用额度准入和结算。

## 动态分配与客户端反馈

1. **月账期**。上游按订阅账期，内部按授权预算池记录。本期 AFP 演算以 100 万的 90% 即 90 万可分配起步，10% 是可调的对账预留。普通 API 以百万分之一元记账，AFP 账也用固定精度整数。实际可用量取内部未占用预算和已核对的供应商可用预算中的较小值，供应商快照后的本地新增消耗、未结预留和其他已知占用各扣一次。开通套餐扣抵的模型和 Harness 时核验超额后付费关闭。 [超额后付费管理](https://docs.volcengine.com/docs/ark/agent-plan-enterprise-postpaid-management?lang=zh) · [标准 API 用量上限](https://docs.volcengine.com/docs/ark/activation-management?lang=en)
2. **周窗口**。北京时间周一刷新，账期切换时重新核算，首尾不足一周按实际时长分摊。每个分段开放时用 `可分配月余额 × 本段剩余时长 ÷ 账期剩余时长` 算周池。上周余量留在月池供后续周重算。临近上游用尽时可下调已开放窗口。供应商的文本周限额、媒体日限额按独立口径同时检查。
3. **5 小时窗口**。预算池统一从该轮首次获准扣费调用起算，5 小时后下一次获准调用开启新窗口。首版取 `周池 × 2 ÷ 7`、当前周池余量、池级短窗上限三者中的最小值。比例参考 Team Max 的 10 万 / 35 万，属于 EWork 可调整的峰值策略。短窗遇周或订阅边界提前截止。供应商返回的限流时间另行核验，媒体与工具也受 EWork 的两档限额约束。
4. **资格变化**。只给启用且获准使用该池的账号分配，是否在线不影响份额。周和短窗分别用 `（窗口总额 − 已结算 − 在途预留）÷ 当前合资格人数` 分配未来可用量，向下取整。新增合资格账号、停用或权限变化时原子更新份额，历史已用量和在途请求保留。分配只在开窗或资格、策略变化时执行。注册、后台变更用持久化的名单版本通知额度服务，网关发现版本滞后时先同步，重复事件按版本去重。旧分配版本的请求确认结算后，退回的差额留在未分配池，随下一次分配释放。
5. **请求准入与结算**。每一步模型或工具调用用 `用户 ID + 请求 ID + 步骤` 去重，按输入、最大输出、张数、字符数、音频时长或工具次数预留上界。检查用户 5 小时与周余额、总池余量和供应商限额后才调用。拿到可信用量后扣实耗并退回差额，明确未扣费的失败退回全部预留，取消或超时但账单不明时保留预留等待对账。跨边界请求保留原账期归属及未确认占用，可能在新账期扣费的任务同时占用新账期的可用预算，直到上游归属确认。无法确定成本上限的能力暂不开放。
6. **显示**。客户端在模型菜单和账户面板展示「本 5 小时」「本周」用量、剩余及恢复时间。发送前估算，耗尽时保留输入和已返回的内容，明确显示限额原因和预计恢复时间。月预算仅在服务端限流及管理员池级运维使用，用户详情不显示个人月额度。管理端增加资格、已用、预留、余额、刷新时刻、费用归因和对账时间，沿用现有用户详情的按钮状态和滚动样式。

### 用当前账期演算

假设从本期开始分配、15 个启用账号均有共享资格、可分配 90 万 AFP、每段都用完。金额和时间取自当前席位作容量演算，正式配置按获准的预算池计算。

| 账期分段（北京时间） | 周池 AFP | 5 小时池 AFP | 人均周额度 AFP | 人均 5 小时额度 AFP |
| --- | ---: | ---: | ---: | ---: |
| 11/11 08:57 至 11/16 00:00 | 135,970 | 38,848 | 9,064 | 2,589 |
| 11/16 至 12/07，三个完整周各自 | 205,700 | 58,771 | 13,713 | 3,918 |
| 12/07 00:00 至 12/12 00:00 | 146,930 | 41,980 | 9,795 | 2,798 |

同一完整周中，若周池已有 45,700 AFP 已用或预留，且当前短窗已有 10,771 AFP 已用或预留，此时第 16 名合资格用户加入。周池剩余 160,000，短窗剩余 48,000。16 人每人可再使用 **10,000 AFP / 周、3,000 AFP / 当前 5 小时**。已用记录保留，最后几 AFP 因取整留在池内。

Team Max 席位抵扣示例。DeepSeek V4.1 Flash 输入 4,000、输出 1,000 token 约 1.25 AFP，Seedream Flash 成功生成一张为 40 AFP，金融库一次为 12 AFP，豆包搜索免费额用完后每次 5 AFP。TTS 合成 1,000 字符约 135 AFP，ASR 转写 1 分钟约 7.5 AFP。组合任务将各步骤相加。费率必须按授权产品保存版本，共享包和标准 API 用各自的表。 [企业版 AFP 抵扣规则](https://ark.volcengine.com/region:cn-beijing/docs/agent-plan-enterprise-afp-credits-billing-rules) · [豆包搜索免费额度](https://docs.volcengine.com/docs/ark/agent-plan-enterprise-search?lang=zh)

## 实施顺序与验收

| 阶段 | 交付 | 聚焦验收 |
| --- | --- | --- |
| 0 · 核验授权和账期 | 确认适用项目、可服务的用户、各能力的凭证和扣抵。用只读 `GetSeatAFPUsage` 对齐 `Quota`、`Used`、`SubscribeTime`、`ResetTime`，用 `GetSeatUsageDetails` 查账。评估标准 API 项目用量上限和各工具的许可。 | 许可有据可查。各能力能核验属于哪一份预算，套餐路线确认关闭模型和 Harness 的超额后付费。 |
| 1 · 后台额度管理 | 从已部署管理台对应源码增加用量账本、名单预览与单人资格、上限管理，先在本地或隔离环境用合成账单演练。独立管理员可审阅并记录调整。 | 15→16 人、停用及恢复、并发注册与最后一份余额争抢、重复提交、月末跨周、超时与重复结算，账号用量和总池一致。以窄窗口和正常桌面宽度核验用户详情滚动和操作反馈。 |
| 2 · 内置对话 | 接入一个可流式调用的模型，打通登录、模型目录、工具调用、额度反馈和 Cloudflare 对账。再逐个加入其他语言模型。 | 已授权账号无需模型配置即可真实发消息，匿名、停用、额度耗尽和会话撤销有对应状态。国内网络验证流式首包、取消和断线恢复。断流重试只占用一次，客户端包和诊断日志只出现 EWork 网关地址与公开模型信息。 |
| 3 · 生图、搜索和专业数据 | 复用客户端工具与结果界面，分别适配能力、用户权限和费率。 | 一条图像请求交付真实附件，联网答案有来源，专业数据有数据日期和查询口径。每一步的实际扣抵可对账，无重复上游调用。 |
| 4 · 语音和记忆 | 打通 ASR → 对话 → TTS，接入按用户隔离的 OpenViking。 | 语音中断和账号切换可停止任务，按时长与字符数对账。两账号无法读写对方记忆，撤回同步可删除已保存记录，存储固定支出纳入池级预算。 |

授权后的真实调用用隔离项目或允许的席位小范围验证。模型用量明细存在延迟，实时放行以本地预留账本为准，并用上游快照复核。发现不明扣费、账期信息失效或预算无法核验时暂停该能力。生产开放前核验同一预算的其他入口和外部占用，套餐用尽后停用对应服务，标准 API 在能设置用量上限的接入点同时配置上游止损。 [席位用量 API](https://docs.volcengine.com/docs/ark/get-seat-afp-usage-api?lang=zh) · [套餐概览](https://docs.volcengine.com/docs/ark/agent-plan-enterprise-plan-overview?lang=zh) · [标准 API 用量上限](https://docs.volcengine.com/docs/ark/activation-management?lang=en)

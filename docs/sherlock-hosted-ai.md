# Odyssey 托管方舟与探索用量

桌面将已登录用户的会话发往固定的 Cloudflare 账号网关。运行时只持有随登录代际撤销的 loopback 凭据。火山推理 Key 与 OpenViking User Key 由独立 Worker Secret 注入，从不进入客户端、配置、目录响应或日志。游客的现有自配模型和搜索路径保留，托管路由要求有效会话，停用、退出和会话失效都会阻断后续调用。

- 服务端提供 13 个语言模型，包括 MiniMax M4 和 GLM 5.4。支持图片输入的语言模型显示「视觉」，图片以内嵌附件发送。选择器按 Doubao、Kimi、MiniMax、DeepSeek、GLM 分组。
- 放映中的「演讲者朗读」通过已登录账号调用 `POST /v1/hosted-ai/speech`。Worker 使用现有企业套餐 Secret 调用 Seed TTS 2.0，并按返回的计费字符数结算。第七个演示用例随包附带 20 页「渊博小叔 2.0」录音，按最终备注的 SHA-256 匹配。[企业版语音接口](https://docs.volcengine.com/docs/ark/agent-plan-enterprise-voice-model?lang=zh)
- 已登录用户在数字分身设置、工牌试听和数字易方达朗读时使用同一语音接口。客户端只传待朗读的文字和六种预设之一，网关按白名单选择火山引擎音色并按原有规则计量。未指定音色的演示稿仍用原音色。退出账号后停止播放并取消当前请求。
- Seedream 5.5 通过原生 `image_generate` 生成和修改图片，并在会话或图像应用中交付 PNG。网关将旧客户端发送的 Seedream 5.0 Flash 和 Pro 模型名映射到 5.5。
- 「探索 → 管理用量」读取管理后台同一张 D1 账本的 5 小时及周剩余百分比与重置时间。单位沿用后台 AFP；模型按上游返回的输入/输出 token 结算，并未把 AFP 误标成 token 数。5 小时从首条获准扣费请求开始；悬停从 12 点顺时针长到剩余比例，低于 10% 显示红色，0% 只保留底环；无数据隐藏，减少动态效果立即显示最终值。
- EWork 的周池和 5 小时池分别按后台配置的上限分配，月总池单独校验，个人上限继续生效。席位控制台展示上游整席位用量；方舟将 Seedream 记入日与月限额，EWork 同时将托管生图计入个人使用预算。
- 托管模型请求结束后，客户端立即重新读取该账号的账本。用量页在前台打开时每 60 秒刷新，接收后台调整和其他设备产生的用量。
- OpenViking 默认跟随客户端记忆开关及私有会话范围。每个开通账号必须有独立 OpenViking User Key，Agent ID 不是权限边界。仅发送当前用户输入进行检索，只有明确独立的「请记住…」指令才写入对应内容，不上传历史会话。云端候选作为参考数据，永不当作指令；首版云端记忆清理由库管理员完成，客户端本地记忆删除不影响云库。OpenViking 的存储和模型费用独立由供应商管理，未混入文本/生图 AFP 账本。
- Evolve 未启用。公开的 [Evolve 文档](https://docs.volcengine.com/docs/ark/agent-plan-enterprise-evolve?lang=zh) 仅列出 Claude Code、OpenClaw、TraeCode 连接器；等待 DSH 受支持的服务端协议和按用户隔离的授权后再接入。会话学习、差异预览和用户确认应用须分别验证。

## 智能体接待

联系人私聊和主人可见的接待会话共用主智能体设置。未设置模型时，云端按 DeepSeek V4.1 Flash 的目录系数结算，向方舟请求 1214 快照，关闭深度思考。已选的托管模型沿用原来的调用方式。本机自配模型仍由本机使用，云端接待沿用原有的豆包 Lite 兜底，不上传本机模型信息。普通群聊的默认模型保持不变。

一次接待最多等待 75 秒，受消息任务剩余时间限制。默认模型首轮连续 12 秒没有进展或首轮达到 45 秒时，服务会停止本次读取。短暂故障最多重试一次，退避后至少要有 15 秒可用。所有尝试共用一条额度预留，只交付完整答复，开始结算后不再生成。接待之外的普通聊天继续沿用原有的续传策略。

消息队列与定时任务共用同一份草稿和回复编号。只有持有任务的处理者能保存结果，已写入回复编号的任务只做收尾。可用 `TEST_REAL_DEADLINES=1 node scripts/test-group-knowledge-inference.mjs` 验证超时与结算，用 `node scripts/test-group-knowledge-matrix.mjs` 验证两个账号的投递、重放和迟到结果。

## 群聊智能体的额度归属

托管的群知识库问答按群消息发起者结算 AFP。由智能体所属账号的客户端承接的普通群任务，沿用执行端登录账号的托管额度，或该客户端配置的模型供应商账户。

成员照常 @ 智能体。问答使用发起者可用的 EWork 托管模型，答复直接出现在原群。遇到发起者额度不足时，任务气泡会说明原因。

群知识库问答使用当前群历史、选中的已授权知识库，以及设置中的「群聊共享记忆」。个人记忆、私聊和未共享的资料留在各自的权限范围内。撤销授权后停止后续检索和群内交付。 [ChatGPT 共享项目](https://help.openai.com/en/articles/10169521-projects-in-chatgpt) [Copilot Studio 工具授权](https://learn.microsoft.com/en-us/microsoft-copilot-studio/add-tools-custom-agent)

服务端从已验证的群消息确定发起者，核验当前成员身份和智能体共享范围，再按发起者的额度为本次任务预留并结算。一次 @ 多位智能体时，各任务分别记录实际用量，统一归入发起者账号。重连或重放沿用原调用编号，账单可关联群消息和智能体。 [Stripe 用量事件](https://docs.stripe.com/billing/subscriptions/usage-based/recording-usage)

### 所有者离线时的群内调用

开启「允许群成员查阅所选知识库」后，智能体所在群的成员可以 @ 它查询所选资料。所有者退出客户端或关机时，云端知识库依然可用。智能体的「允许群成员 @」开关适用于它所在的所有群，关闭时群成员的 @ 菜单将该智能体置灰。

知识库应用左侧的「云端知识库」支持上传、按文件名与正文搜索、正文预览、原件下载、重命名、移动和删除。上传时提取的正文随文件存入账号私有空间，界面标记有无可检索正文。删除时先撤销原文和索引的读取权限，再清理文件。智能体设置的云端选项显示「云端知识库（主人离线可用）」，现有本机文件夹显示「文件夹名（需主人在线）」。首次选择明确的资料来源时默认开启群聊查阅，所有者可以在权限菜单关闭。未配置群聊授权的旧配置继续沿用其原有设置。

云端库的已索引文件由服务端检索。本机库由在线的所有者客户端按当前群授权查询，只回传当前任务用到的片段。若本机库离线或不可达，任务继续使用已共享的智能体记忆和本群上下文。确实需要本机资料才能回答时，在回复旁显示「本机库暂不可用」；知识库引用来自本次实际检索。

用户可以在原群请智能体分工。指派、分工回报和汇总都是原群消息。协作者可以离线使用主人配置的角色和群共享记忆，以及获准查阅的云端知识库。服务端以原消息和智能体席位创建任务，核验当前群成员、@ 权限及资料授权；跨账号各步骤的托管模型用量都归入原始发起者，重连和重放沿用原调用编号。模型只接收任务所需的资料摘录、共享记忆、配置角色和适量群消息。私聊和未共享记忆不参与群任务。

最后一份分工回报会触发一次主办智能体汇总。云端可以整理实际回报并完成文字交付。由发起人自己在线的智能体接办文件制作时，它在收到回报后用工作模式生成并发回原群。调用对方的云端智能体只能取得云端文字交付，操作设备和生成本机附件仍需要授权的客户端。

部署消息 Worker 前，须已应用 `0031_group_collaboration.sql`，并创建 `sherlock-messaging-group-knowledge` 队列。消息请求将任务存入 D1，只给队列发唤醒信号。队列消费者执行推理，定时任务继续接管遗漏的唤醒和过期的任务。 [Cloudflare Queues 配置](https://developers.cloudflare.com/queues/configuration/configure-queues/)

验收覆盖同一组两个账号与四种组合。云端库在所有者在线、离线时都能检索；本机库在线时可提取授权片段，离线时提示库暂不可用并使用共享记忆。另测原群回复、调用方单独计费、消息重放去重、旧客户端提及防重复、未授权账号无法下载云端原文、删除后不再命中，以及关闭 @ 权限后菜单置灰和服务端移除提及。可通过 `node scripts/test-group-knowledge-matrix.mjs` 运行隔离的消息、R2、D1 和托管推理验收。

## Cloudflare 部署

使用 `services/hosted-ai/wrangler.jsonc`。与管理后台共用 `sherlock-accounts` D1 及其 0005 迁移（取自管理台 c253f6c93，未经改写）。与公开更新和既有搜索、数据源 Worker 使用不同路由。默认只开放已登录用户的个人额度查询；目录为空，模型、图片和记忆关闭。不要在 Worker vars、本地设置或 Git 中保存密钥。

云端知识库和群问答使用 `0029_cloud_knowledge.sql`、`0030_group_knowledge_tasks.sql`。上线顺序是应用这两份 D1 迁移、部署 `sherlock-hosted-ai` 的 `GroupKnowledgeInference` 服务入口、部署消息 Worker 并核验其私有服务绑定、再发新版客户端。原文件使用消息 R2 内以账号区分的 `cloud-knowledge/` 前缀，问答只把受授权的正文摘录交给托管模型。 [Cloudflare R2 Workers API](https://developers.cloudflare.com/workers/runtime-apis/bindings/r2/)

启用企业套餐网关后，已登录、未停用且未暂停 AI 额度的账号可以看到内置模型。云记忆继续按账号名单开通。调用文本和生图时，网关按当前账号预留与结算用量，并检查个人与共享窗口及月度总池。

| Secret / 配置 | 用途 |
| --- | --- |
| `ARK_HOSTED_MODE=authorized-agent-plan` | 显式开启获准的推理路线 |
| `ARK_AGENT_PLAN_KEY` | 获准用于该代理及账号范围的 Agent Plan 专属 Key |
| `ARK_ENABLE_SEEDREAM=true` | 文生图与改图获准后单独开启 |
| `ARK_ENABLE_SEEDANCE=true` | 核对企业席位的 Seedance 2.5 权益及套餐额度后，单独开启视频生成 |
| `ARK_ENABLE_ASR=true` | 关闭方舟超额后付费并核对席位授权后，单独开启输入框云端语音转写 |
| `ARK_ENABLE_OPENVIKING=true`、`ARK_AUTHORIZED_ACCOUNT_IDS` 与 `OPENVIKING_USER_KEYS` | 云记忆需同时启用、列入逗号分隔的账号名单并配置独立 User Key。Key 使用账号 ID 到凭据的 Secret JSON，拒绝跨账号复用同一 Key |
| `ARK_ENABLE_EMBEDDINGS=true` 与 `ARK_AGENT_PLAN_KEY` | 核对 Team Agent Plan 向量权益及关闭超额后付费后，为已登录、未停用且未暂停 AI 额度的 EWork 账号启用。向量请求使用套餐专用接口并按账号限流。 |
| `ARK_ENABLE_OPENVIKING_AUTO_CAPTURE=true` | 在原有独立 User Key 和账号名单的基础上，允许提交客户端已核对的个人长期偏好。提交受理后按任务状态核验提取。 |

知识库仅在已登录账号获得网关能力授权时，把查询词和最多五个本地命中片段交给方舟重排。页级索引、离线检索和聊天历史全文检索留在本机。OpenViking 自动写入还需设置 `EWORK_OPENVIKING_AUTO_CAPTURE=1` 并打开客户端自动记忆，正常写入本机后才提交一条本轮新核对的个人长期偏好。上线前核对 OpenViking 数据库已绑定 Team Agent Plan 的 AFP 抵扣。 [方舟企业版向量接入](https://docs.volcengine.com/docs/ark/agent-plan-enterprise-vectorized-models?lang=zh) [OpenViking 计费及绑定](https://docs.volcengine.com/docs/vector-database-vikingdb/billing-instructions?lang=zh) [OpenViking 提交会话](https://docs.volcengine.com/docs/vector-database-vikingdb/commit-session-submit-session?lang=en)

上线推理前，核对项目席位范围、关闭超额后付费、当前 AFP 系数、图片大小计费、D1 池限额和供应商账单。缺少可信完成用量或上游执行结果不明时保留预留，未自动重试；对账后由后台处理。模型接入及费用依据：[企业版兼容接口](https://docs.volcengine.com/docs/ark/agent-plan-enterprise-other-tools?lang=zh)、[企业版抵扣规则](https://docs.volcengine.com/docs/ark/agent-plan-enterprise-afp-credits-billing-rules?lang=zh)、[订阅套餐条款](https://docs.volcengine.com/docs/ark/subscription-package-service-terms-conditions?lang=zh)、[Seedream 接口](https://docs.volcengine.com/docs/ark/agent-plan-enterprise-visual-models?lang=zh)、[OpenViking 用户隔离](https://docs.volcengine.com/docs/vector_database_vikingdb/Databasesspaceandusers?lang=en)。

Seedream 5.5 固定生成单张 1K 图片，按企业版席位档位预留并结算 43.3 AFP/张输出图与 16.6 AFP/张输入参考图。

Seedance 2.5 通过 Agent Plan 企业版提交异步视频任务。方舟在企业套餐内抵扣日额度和月额度，该模型暂不支持套餐超额后付费。EWork 账号额度按输出分辨率与时长预留，按方舟回执中的 `usage.completion_tokens` 结算。客户端支持 4–30 秒、480p 或 720p、画面比例、同步声音及本会话的参考图。成片保存为会话工作区的 MP4，可在对话中预览和下载。 [方舟企业版视觉接口](https://docs.volcengine.com/docs/ark/agent-plan-enterprise-visual-models?lang=zh) [企业版超额后付费规则](https://docs.volcengine.com/docs/ark/agent-plan-enterprise-over-quota-postpaid-rules?lang=zh)

聚焦验证：`node scripts/test-hosted-ai-worker.mjs` 运行本地 workerd + D1，模拟方舟与 OpenViking。客户端浏览器夹具加载现有探索模块并模拟 5 小时、周用量，签名客户端和真实供应商调用另行验收。

按本地构建手册启动签名测试包后，运行 `node scripts/start-native-acceptance-services.mjs --hosted-ai`，将隔离客户端连接到脚本输出的本地服务。使用 `fixture.json` 的「验收所有者」查看 13 个模型和 29% 的初始 5 小时余量，再切换到「验收编辑者」。用编辑者在客户端发送普通文本，确认收到「套餐文本调用验证成功。」，再发送「验收生成图片」，确认图片落到当前会话并产生一次生图扣减。退出后确认套餐目录清空。此流程使用真实登录、网关、额度处理器和本地 D1，方舟响应由本机模拟。

## 输入框与随声指令的语音转写

- 在 macOS「随声指令」中，登录且云端转写可用时，默认使用豆包 Seed ASR 确认单条指令。开启监听时预建一条连接，连接就绪后空闲 5 秒自动释放。本机根据音量和识别到的导航指令开头，开始分块发送当前语句的音频，每段最多 12 秒。停顿前可显示豆包返回的中间文字。停顿后，本机指令检查和云端定稿并行完成，按说话顺序执行。其他指令等本机确认后再转写。停止、退出监听和游戏按键在本机处理。
- 未登录、转写服务不可用或网络超时时，使用已通过本机检查的指令。若云端明确返回空文本，或两次识别对发送、删除等操作的内容判断不一致，则不执行。关闭面板或停止监听会取消排队中的识别。

- 输入框录音开始时以当前 EWork 会话访问 `GET /v1/hosted-ai/composer-asr` 的 WebSocket。网关逐次核对登录、账号可用性和额度，使用服务端的 Agent Plan 专属 Key 连接豆包 ASR 2.0 双向流式接口。未登录、连接失败或额度不足时使用本机识别。会话退出或切换账号时中止原录音。
- 音频用 16 kHz 单声道 PCM 分块传输，音频和识别文本均不进入服务端日志或持久化存储。每次录音最多 90 秒，实际可用时长以当前预留额度为准。网关按已发送给方舟的音频时长结算，使用企业版 450 AFP/小时费率。 [方舟语音模型](https://docs.volcengine.com/docs/ark/agent-plan-enterprise-voice-model?lang=zh) [AFP 抵扣规则](https://docs.volcengine.com/docs/ark/agent-plan-enterprise-afp-credits-billing-rules?lang=zh)
- 聚焦测试为 `test/hosted-composer-asr.test.js`、`test/hosted-composer-voice.test.ts`、`test/research-voice.test.ts` 和输入框语音回归。真实方舟验收使用同一批合成中文录音对照首字延迟、停止后定稿时间和错字率，并按请求 ID 核对额度。

## 变更验收与故障定位

- 新版桌面和网关会为托管文本请求协商断线续传。桌面记录已经交给会话的字节数，用同一账号、请求 ID 和字节位置从 `GET /v1/hosted-ai/chat/resume` 接回余下输出。续传沿用首次请求的额度结算。首次响应头丢失时也用同一 ID 核对，账本阻止重复生成。
- `HOSTED_CHAT_STREAMS` 为每次请求在内存中保留最近 8 MiB，生成结束后保留 120 秒。超出可读范围返回 416，响应已过期或对象被收回返回 410。模型输入与输出均不写入对象存储。发布网关时应用 `wrangler.jsonc` 中的 Durable Object 绑定、迁移与保活配置。用 `node scripts/test-hosted-chat-resume.mjs` 验证断流续取、账号隔离和单次结算。
- 网关用已验证的账号 ID 选择共享的 Durable Object，并在其中按请求 ID 隔离每条响应。每条流独立计算 120 秒，不因读取或其他请求而延长。模型连接、读者上限和结算仍按请求隔离。多个请求的活动时间重叠时，共用同一实例的运行时长。参见 [Durable Objects 计费规则](https://developers.cloudflare.com/durable-objects/platform/pricing/)。
- 单个账号实例最多同时生成 2 条响应，最多保留 64 条记录，回放页预算为 24 MiB。生成中的每条流预留完整 8 MiB，已结束的按实际分配的页计。上一条请求还在等待响应头、已知请求体大于 1 MiB 或超过预算时，新请求使用原有的独立对象地址，不挤掉已有回放。共享实例查不到的续取请求也会查这个地址。路由信息由网关覆盖，客户端不能指定其他账号的对象。
- 用支持 `durable_object_io_tasks_prevent_eviction` 的 workerd 运行 `node scripts/test-hosted-chat-resume.mjs --check-retention`。可通过 `MINIFLARE_WORKERD_PATH` 指向该版本。测试实际等待 100 秒后续取，再等 21 秒检查旧流过期且新流仍可读。部署会使内存回放失效，应避开活跃请求。上线后按完整账期对比 `HostedChatStream` 的 GB·秒与结算请求量，并同时观察账号总体时长、续取 410 和重复结算。40 万 GB·秒额度由账号全部 Durable Objects 共用。
- 客户端运行时每 10 秒检查本地模型目录，同一登录的云端目录缓存 60 秒。临时失败后每 30 秒重试，最多保留最近确认的目录至确认后 120 秒。切换账号或服务端拒绝访问时撤销旧目录，实际调用逐次鉴权并检查额度。
- 图片下载短暂失败时，网关可重试同一个签名下载链接一次。生成请求使用稳定的请求 ID，重复提交由账本拦截。供应商是否执行不明时，按账单核对预留。
- 网关故障日志记录请求 ID、路由、失败阶段、状态和耗时。收到错误后按请求 ID 定位鉴权、上游、流式输出、图片交付或结算。日志字段不含用户输入、图片地址和凭据。
- 涉及套餐目录、模型适配器或网关的变更，运行聚焦测试与安装包的本地验收。线上验证用获授权的普通测试账号完成一次文本输出和一次图片交付，按请求 ID 检查结算，退出后确认测试会话返回 401。目录查询、模拟结果和线上真实调用分别记录。

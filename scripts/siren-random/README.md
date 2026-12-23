# Siren 随机语音验收

在 macOS 仓库根目录执行。每轮使用新名字。默认将数据留在 Git 忽略的 `output/siren-random`，可用 `SIREN_ROUNDS_DIR` 指向同一台机器的其他验收目录。

```sh
python3 scripts/siren-random/draw.py trial-01 --count 48
python3 scripts/siren-random/draw.py trial-02 --count 64 --voice Tingting --voice Meijia
```

生成端需要 Python 3.10 以上、ffmpeg 和本机安装的普通话声线，可用 `say -v '?'` 查看。每轮从 15 类场景抽样，变化起点、目标、语序、音色、语速、间隔和噪声。词汇来自虚构工作区。生成时会检查当前目录以往轮次，去掉只改礼貌前缀的重复句。新一轮需在软件版本确定后生成，不能按识别结果删题或换题。

- `fixtures/<轮次>/oracle.json` 在合成前写入，保存目标、说法和初始状态。
- 播放器只用 `play.json`、`seal.json` 和对应的 `.s16` 文件。每段为 16 kHz 单声道有符号小端 PCM，最后附 700 毫秒静音。计时用加噪前最后一个有声帧的末尾。精度受 20 毫秒分帧和界面刷新周期影响。
- 两个系统分别从同一状态接收相同音频。仅在已确认目标程序实际监听、虚拟输入隔离、测试窗口在前台时播放。用虚构数据和真实列表控件执行，全程禁止对外写入。生成器和计分器不会启动应用、修改麦克风、操纵桌面或访问网络。

## 用独立模型自由出句

可选用本机的 [MLX LM](https://github.com/ml-explore/mlx-lm) 和 [Qwen3 4B Instruct 的 4 位权重](https://huggingface.co/mlx-community/Qwen3-4B-Instruct-2507-4bit)。下面的脚本只在出题时加载本地模型目录，客户端不依赖这个模型。模型只读虚构页面、单步目标和随机语气。它看不到识别器、参考说法、其他轮的答案或实测结果。

```sh
python3 scripts/siren-random/stories.py draw talking-01 --count 48
python3 scripts/siren-random/stories.py write talking-01 --model "$MLX_MODEL_DIR"
python3 scripts/siren-random/stories.py review talking-01
python3 scripts/siren-random/stories.py seal talking-01
```

在支持测试画布的窗口中，可以在 draw 时加 `--count 60 --boards 16`。这 60 个随机场景包含 16 个看板任务。保留 `test/fixtures/siren-board.ts` 的四角位置，每次独立抽取四个不同标题、起始宽高、选区、目标以及新的属性值，涵盖连续撤销与明确拒绝修改。初始化时核对四张卡片的原值，评分时要求未指定的位置、宽高和标题都保持原样。

也可以用 `--count 60 --boards 12 --sheets 17`，其中有 12 个看板任务、17 个表格任务和 31 个其他任务。每份表格都会重新抽取四家虚构门店、三列指标、排列、数值和编辑目标。出句模型只接收业务名称和意图，不提供单元格地址。数值修改、增减、同列多项赋值、表头修改、修改再撤销和假设性要求分开统计。表格和画布都可从界面操作。

表格使用隔离目录中的 SpreadsheetStore、SpreadsheetService 和 WorkspaceRunner，语音写入走正常权限、版本和回执检查。手动编辑或其他语音产品在界面里按回车或切换焦点才会保存。逐格比较 20 个可见单元格和已保存值，未提交的内容不能通过。模板之外的额外表页或格式等变更同样算失败。测试不打开用户工作簿。这个简化视图只覆盖指定范围内的中文表头和非负整数，不覆盖完整编辑器、公式或图表。

1. 在版本确定后抽取目标。默认加入连续三句话的任务，也允许搜索空结果。每一轮保留目标数量、顺序和逐句初始条件。
2. 核对每句是否像日常口语、是否忠实于目标。只在有歧义、漏项、额外操作、格式不合要求或重复时修正，用 `drafts/<轮次>/edits.json` 保存句子编号到 `[修正后的句子, 修正原因]` 的映射。改完重新运行 review。不得为了适配识别器改词。
3. 核对通过后再合成录音。seal 会核对目标和审阅结果的摘要。原句和修正原因一起保存在评分文件里。未完成的生成可以继续，已封存的轮次不能覆盖。
4. 用下文的统一评分口径测量。应把自由说法和程序拼句分轮报告，两轮难度会不同。

## 句中停顿与环境声

在抽取新批次时加 `--room`。两种出题方式都支持。自由口语在 `draw` 时锁定每题的环境和音频种子，按核对后的说法确定停顿位置。复核或封存时不用重传参数。

```sh
python3 scripts/siren-random/draw.py room-01 --count 64 --room
python3 scripts/siren-random/stories.py draw room-02 --count 72 --boards 16 --sheets 16 --room
python3 scripts/siren-random/test_acoustics.py
```

- 按题混合安静、连续有色噪声和 50 或 60 Hz 嗡声。存在环境声时先播放 300 至 620 毫秒底噪，再开始指令。报告展示的是合成时设定的信噪比。
- 在合适的标点或连接词处分句，随机插入 160 至 580 毫秒停顿。分段用同一声线和语速生成，按 20 毫秒有声帧拼回一个文件。报告可核对停顿位置和长度。取最后一段语音的末尾计时，两个系统收到相同的波形。
- 反悔句仍是一道题。未等说完就执行，后来再撤销，也记为误触。声音处理检查仅验证波形、功率、边界和格式，不计入控制成绩。

## 评分

计分器读取外部实测工具写入的 `runs/<名称>.ndjson`。每行一条，记录 `round, id, product, rev, deck, initial, final, audio, events, observedUntil, problem`。产品取值为 `siren` 或 `sky`，`rev` 是测试客户端的 Git 提交，`deck` 是播放清单的 SHA-256。分段跑的记录可以用逗号串联。只给一个名称时可检查进度。两组记录齐全且状态、哈希和焦点检查通过后才可对比。

```sh
python3 scripts/siren-random/grade.py trial-01 first-a-siren
python3 scripts/siren-random/grade.py trial-01 first-a-siren,first-b-siren second-a-siren,second-b-siren trial-01-pair
```

音频记录包含 `sha256, start, tail, duration, elapsed, expected, ok, device, rate`。三个时刻 `start, tail, observedUntil` 和事件时间戳 `at` 采用同一毫秒时钟。虚拟设备的 44.1 或 48 kHz 播放回调包含 480 毫秒前导和 130 毫秒尾垫。两次测量核对设备及采样率。每次界面变化在动画帧记录 `type=render`、`value` 为完整状态及点击次数。前台变化记 `type=focus`。保护项包括草稿完好、未打开意外弹窗、未调用写服务。多句之间的计划间隔另有设备预热和进程启动开销，详情页显示每一侧实测尾音到下一句起点的时间。每个任务最后一句尾音后继续观察 9.5 秒。

正例要求每一步均达到目标，未要求改变的状态必须保留。多轮任务在下一句开始前核对上一步。计时取尾音到最终状态持续达标的第一帧，提前完成的原始值另存，等待按零计算。负例中任何点击或状态变化都计为误操作。两边共同完成的任务单独计算速度，并对整项任务配对重采样 5,000 次估计差值区间。小样本区间只用于诊断。两版 Siren 对照只说明版本差异。

## 逐项回听

在同一个工作目录下运行以下命令。每个 `--pair` 后面依次为轮次、A 的记录、B 的记录、顺序与干扰说明。重复该参数可以在同一文件内分轮展示。脚本会从原始观测重新评分，拒绝缺失任务、不同起点、音频不一致或相同版本的两侧数据。

```sh
python3 scripts/siren-random/report.py \
  --pair trial-01 first-a-siren,first-b-siren second-siren 'A、B、A 分段运行'
```

使用浏览器打开工作目录下的 `proof/对比详情.html`。文件内嵌合成音频，无需联网。选择场景或结果可以单独查看落后、失误或改善的任务。成功率差取 B 减 A，耗时差取 A 减 B，两者为正都表示 B 更好。命令行计分器的两个差值均按 A 减 B 输出。

“每步在指定时间内做对”按当轮所有正例计算。先要求任务整体完成，再逐句检查从尾音到达标所需的时间。可以选择 0.3 至 9.5 秒的时限，并用“B 未在时限内做对”回听遗漏、超时或部分完成的任务。切换时限不影响原始合格判定或两侧共同成功项的计时。

## 隔离实测客户端

在 Apple 芯片 Mac 上从已核对的产品提交准备独立目录。需要本机签名身份、客户端开发依赖、Siren 的正常授权和登录状态。脚本只构建本地目录中的测量客户端，不替换日常使用的程序。这个客户端只加载虚构工作区，使用与产品相同的麦克风、识别、指令控制器、列表控件和画布操作协议。导航、部分界面以及持久化使用隔离实现，文档写入、外部操作和发送均不开放。

```sh
export SIREN_ROUNDS_DIR="$PWD/output/siren-local-demo"
zsh scripts/siren-random/prepare.zsh
python3 scripts/siren-random/play.py check
```

`check` 只核验签名、窗口、随机画布和表格初始值，不开启麦克风。实测前先用新的轮次名生成并封存口令。对比两个 Siren 版本时先各自构建，再将同一份封存目录完整复制到两个工作目录。跑完后把两侧的记录汇入同一轮工作目录的 `runs/`，保留文件名和原始内容。测试窗口关闭了通用模型规划、桌面控制和任务发送，保留了语音识别及原生控件操作。实测反映指定范围内的完成情况。

- 新版测试工作区会在预热结束后、每题第一次放音前检查焦点和初始状态，按屏幕物理像素记录导航、搜索框、标签、卡片字段和表格单元格的布局摘要。工作区内部留出少量边距，抵消 macOS 的一像素高度变化，外层遮挡范围保持不变。可用下方命令对封存轮次的不同页面进行无声检查。脚本在 1026 和 1027 两个高度加载原始状态，并验证真的移动一个按钮能被检测出来。环境变量 `PLAYWRIGHT_MODULE_PATH` 和 `PLAYWRIGHT_EXECUTABLE_PATH` 可用于指定本机的 Playwright 与 Chromium。

  `node scripts/siren-random/check-layout.cjs "$SIREN_ROUNDS_DIR/bench" "$SIREN_ROUNDS_DIR/fixtures/trial-01/play.json"`

- 准备好隔离环境后，临时将系统输入设为已经安装的 Splashtop Remote Sound，保持现有音频输出和音量不变。不要在远程共享、会议、录音或其他设备使用此通道时跑测。测试器会拒绝使用实体麦克风或把合成口令发往系统默认输出。
- 运行 Siren 时虚拟输入必须空闲。客户端按已有配置使用登录账户的语音服务，传输的测试音频是本机合成的虚构内容。另测 Skydive 时先关闭 Siren 的语音测试实例，通过官方客户端单独开启 Skydive 语音并确认输入。没有进程和活动虚拟输入时测试器会拒绝播放。分开运行，不允许两边同时监听。
- 新构建的测试客户端会在每一句播放前核对 Core Audio 的实际输入进程与代码签名，需要 macOS 14.2 或更高版本。仅在指定虚拟输入被目标产品单独使用时放行。日志中的 `audio[].listener` 只保存产品标识和公开版本。同名进程、后台助手、另一应用正在使用虚拟输入、同一段内版本变化都会打断测试。核对发生在播放之前，第二句开始前的实测间隔包含这段时间。
- 播放时保持测试工作区在最前，检查没有其他敏感窗口和悬浮内容。按 Escape 可中止，切换焦点会终止当前试次。运行结束后关闭语音，恢复原来的系统输入。脚本不会更改设备或代为激活 Skydive。
- `--first` 和 `--last` 按一开始计数，包含两端。分段使用新记录名。不重放已获有效观测的失败样本。换版或调整策略后另抽新一轮，不能在旧题上多次尝试后报最高成绩。

```sh
python3 scripts/siren-random/play.py siren trial-01 left
# 先打开隔离工作区，最多等 120 秒让操作者通过官方入口开启 Skydive 语音并切回工作区
python3 scripts/siren-random/play.py sky trial-01 right --await-voice 120
python3 scripts/siren-random/report.py --pair trial-01 left-siren right-sky '先运行 Siren'
```

等待期间不播放语音。签名、输入设备及前台状态连续两秒符合条件后才进入测试。可省略等待参数，此时要求调用前已经就绪。两款产品必须共用同一版测量客户端，每一段都要有对应的监听凭据。历史上没有凭据的 Siren 记录仅供旧版对照。任何一组缺少有效样本都不能作为整轮比对。结束或中断后请从官方入口停止语音并恢复输入。

原始观测仅保留在测试工作目录。报告仅带合成测试口令、核验所需的界面字段和计时，不导出账户、麦克风服务日志、客户端配置及缓存。

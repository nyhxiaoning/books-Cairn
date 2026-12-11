# Cairn：AI Agent 项目学习与面试说明

> 用途：从真实代码理解项目，并把它讲成一个有边界、有证据的 AI Agent 工程项目。  
> 项目分析基于当前仓库代码与文档；生成日期：2026-12-07。  
> JD 状态：当前工作区未找到目标岗位 JD。本文先按通用 Agent 应用工程岗位整理；拿到 JD 后，应在第 12 节逐条映射，不能把 JD 技术词反写成项目已实现能力。

## 1. 一句话定位与真实边界

**Cairn 是一个本地优先的 AI 阅读 Agent 桌面应用：它把用户拥有的电子书加工成可按预算完成的、有章节来源的学习路径，并通过受控工具调用让读者围绕当前书籍和已读书籍进行可追溯问答。**

面试时把它拆成两个协作但职责不同的 AI 子系统：

1. **内容构建流水线**：解析电子书 → 章节级结构化笔记 → 分类与路径规划 → 按站点生成结构化幻灯片 → 语音合成。它是可恢复、以批任务为主的生成工作流。
2. **Companion 伴读 Agent**：收集当前阅读上下文 → 由模型选择只读工具 → 按需读取笔记或原文 → 校验引用 → 流式返回答案。它是多轮、交互式、工具驱动的 Agent。

不要把这几个概念混为一谈：

- **它有 RAG 式的知识访问，但当前核心伴读检索不是向量数据库 RAG。** 当前书以章节笔记、路径和按需读取原文为主要知识层；跨书检索主要在少量已关联书籍的章节笔记中做词项匹配。仓库未发现 embedding、向量索引或向量数据库链路。
- **它是 Agent 应用，不是 Agent 平台。** 有一个面向阅读任务的工具循环，不是多 Agent 编排框架，也没有通用用户/租户系统。
- **它是本地优先，不等于所有数据永不出机。** 电子书在本地解析，但构建时章节内容会发送给所配置的模型供应商；可选云同步会上传同步白名单内的播放数据，具体排除了原书全文。使用 WeRead 等外部能力时也会按对应功能发送必要元数据。解释数据流时要逐项说明。

## 2. 系统总览

```mermaid
flowchart LR
  U[读者] --> UI[React Webview
书架 / 阅读器 / Companion]
  UI <-->|Electrobun typed RPC| MAIN[桌面主进程
composition root]
  MAIN --> BUILDER[BookBuilder]
  BUILDER --> PARSE[本地解析与分章]
  PARSE --> MAP[map：章节笔记]
  MAP --> PLAN[classify / reduce / recap]
  PLAN --> SCHED[可恢复 deck scheduler]
  SCHED --> SLIDES[结构化幻灯片生成]
  SCHED --> TTS[语音合成]
  SLIDES --> LIB[(本地 Library 文件库)]
  TTS --> LIB
  MAIN --> AGENT[Companion Agent loop]
  AGENT --> TOOLS[只读工具
read_notes / read_chapter / recall_reading / consult_universe]
  TOOLS --> LIB
  AGENT --> ROUTE[provider/model 路由]
  BUILDER --> ROUTE
  ROUTE --> LLM[pi-ai 适配的模型服务
OpenAI / Codex / Anthropic / Google / ...]
  TTS --> NARRATOR[Edge TTS narration service]
  MAIN -.可选.-> WORKER[Cloudflare Worker]
  WORKER --> D1[(D1 元数据 / 账号)]
  WORKER --> R2[(R2 播放资源)]
```

### 2.1 组件职责

| 层 | 当前实现 | 面试解释 |
| --- | --- | --- |
| 交互层 | React、Electrobun Webview、`packages/ui` | 展示书架、阅读路径、幻灯片、音频和 Companion；只负责 UI 状态与调用桥接 |
| 桌面应用层 | `apps/desktop/src/main` | 进程组合根、RPC handler、文件/网络/模型访问、窗口事件与取消信号 |
| 领域核心 | `packages/core` | 解析、数据类型、pipeline、Agent 数据契约、预算、引用校验、存储接口；尽量不依赖 UI 框架 |
| 模型适配层 | `main/provider.ts`、`main/route.ts`、`main/pi-provider.ts`、`main/companion/model.ts` | 把供应商、模型、凭据和能力差异封装到统一调用路径 |
| 本地数据层 | `core/store/*`、Library 目录 | 以文件 JSON 保存章节、笔记、路径、deck、阅读记录和会话；没有本地关系型数据库 |
| 可选同步层 | `apps/sync-worker`、D1、R2 | Worker 管理账号/会话/版本和资源索引，R2 存播放资源；不是 Agent 的向量检索服务 |

`main/index.ts` 是 composition root：在那里创建 `BookBuilder`、Library、provider 路由、Universe、sync 等进程级对象，再注入 RPC handlers。依赖方向是：领域逻辑依赖接口，运行时实现接口。这样的边界能让 pipeline 用假模型、假存储测试，也能避免 Webview 直接接触 Node 文件系统、API key 或网络凭据。

### 2.2 核心目录导航

| 想理解什么 | 入口文件 |
| --- | --- |
| 应用如何组装 | `apps/desktop/src/main/index.ts` |
| 前端与主进程的契约 | `apps/desktop/src/shared/schema.ts`、`apps/desktop/src/bridge.ts`、`apps/desktop/src/main/rpc.ts` |
| 用户如何提问及 Agent 循环 | `apps/desktop/src/main/companion/run.ts` |
| 书籍工具与原文读取 | `apps/desktop/src/main/companion/book-tools.ts` |
| 上下文构造、压缩、引用校验 | `packages/core/src/companion/context.ts`、`compact.ts`、`citations.ts` |
| 当前书与跨书工具 | `apps/desktop/src/main/companion/shelf-tools.ts`、`universe-tools.ts` |
| 模型路由与供应商 | `apps/desktop/src/main/provider.ts`、`route.ts`、`pi-provider.ts`、`companion/model.ts` |
| 书籍处理总流程 | `packages/core/src/books/builder.ts` |
| map/reduce/deck 生成 | `packages/core/src/pipeline/map.ts`、`reduce.ts`、`build.ts`、`slides.ts` |
| 可恢复任务与渐进生成 | `pipeline/job.ts`、`pipeline/scheduler.ts` |
| Library 读写 | `packages/core/src/store/library-disk.ts` |
| 云同步资源清单 | `packages/core/src/sync/manifest.ts`、`sync/local.ts`、`apps/desktop/src/main/sync/service.ts` |

## 3. 用户交互：从点击到回答

### 3.1 Webview 和主进程边界

1. React 页面从 `bridge.ts` 发起有类型约束的 RPC 请求；请求与事件共享 `shared/schema.ts` 定义的契约。
2. `rpc.ts` 接收参数，检查书籍 ID、输入长度和当前任务状态，再调用注入的 service。
3. 模型、文件系统、TTS 和云网络都留在主进程。Webview 收到的是状态、生成结果和允许展示的音频 URL。
4. 长任务既有推送事件，也保留查询当前进度的 RPC。这样窗口重载或事件丢失时仍能恢复 UI。
5. Companion 请求可通过 AbortController 取消；同一时刻运行中的会话会拒绝第二个并发发送，防止本地单会话状态交错。

### 3.2 UI 到模型的回答时序

```mermaid
sequenceDiagram
  participant R as Reader
  participant UI as CompanionPane
  participant RPC as Main RPC
  participant A as runTurn / Agent
  participant T as 本地只读工具
  participant M as Model provider
  participant L as Library
  R->>UI: 提交问题（可带选中文本/当前站点）
  UI->>RPC: companionTurn(bookId, question, nodeId, selection)
  RPC->>A: 校验输入、建立 AbortSignal
  A->>L: 读路径、章节笔记、会话、书架状态
  A->>M: 带系统约束和上下文开始流式 Agent turn
  M-->>A: 文本增量或 tool call
  A-->>UI: draft / tool start / tool end 事件
  A->>T: 执行有 schema 的只读工具
  T->>L: 读取受限章节笔记或原文
  L-->>T: 笔记 / 原文
  T-->>A: 带 resultId 与来源 refs 的 tool result
  A->>M: 将工具结果加入上下文，继续决定或作答
  M-->>A: 最终回答和引用标记
  A->>A: 解析引用、校验 ref、校验原文引语
  A->>L: 持久化会话与 evidence
  A-->>UI: final answer + clickable citations
```

### 3.3 前端要讲的工程点

- **流式体验**：模型输出增量映射为 draft 事件；工具调用起止也作为事件展示，让用户能看到 Agent 正在查什么。
- **长任务体验**：书籍路径先安装，deck 和音频随后逐站到达；阅读 UI 将站点显示为 pending/ready/failed，而不是隐去未完成站点。
- **前后台优先级**：用户提问时会暂停非前台 deck 生成，释放并发/模型预算给回答；问题完成后再恢复队列。
- **取消与恢复**：导入、生成、Agent 运行都有取消信号；生成阶段落盘的任务结果供下次续跑。
- **本地播放器资源**：音频由 loopback server 提供，服务绑定 127.0.0.1、随机端口和每次启动的 token；Webview 不持有磁盘绝对路径。
- **偏好隔离**：UI 语言、主题、字号、默认倍速留在 Webview localStorage；需要访问秘密或系统能力的设置才进入主进程。

## 4. Agent 与 RAG：面试中最容易被追问的部分

### 4.1 Agent 的运行时构成

当前 Companion 使用 `@earendil-works/pi-agent-core` 的 `Agent` 执行流式工具循环，模型流由 pi-ai 提供。Cairn 自己定义 system prompt、工具 schema、工具执行函数、会话记忆和引用校验。

Agent 每轮最多执行 12 次工具调用，按顺序执行；参数 schema 有长度、数量和整数范围约束。当前工具集合包括：

| 工具 | 用途 | 输入/输出边界 |
| --- | --- | --- |
| `read_notes` | 读取当前书最多 4 章的结构化章节笔记 | 不传任意文件路径；按 chapter index 读取；笔记输出有大小限制 |
| `read_chapter` | 读取当前书最多 2 章原文 | 原文最多 12,000 字符/章；用于核实细节和直接引语 |
| `recall_reading` | 从用户已完成的其他书籍路径找相关站点 | 词项匹配路径标题/brief，最多返回 8 个站点 |
| `consult_universe` | 在当前书已关联的专家书笔记中找相关章节 | 最多 4 本书、8 个 excerpt；当前用词项匹配，不是 embedding 检索 |
| `read_universe_chapter` | 从允许列表里的关联专家书读取原文 | 每轮开始确定专家 allowlist；每次最多 2 章 |
| `ask_user` | 对无法从上下文解决的实质歧义提出澄清 | 最多 4 个选项；澄清后结束本轮 |

`web-tools.ts` 中有 URL 获取、SSRF 防护等实现，但 `run.ts` 当前构建给 Agent 的 `makeTools()` 没有注册网页搜索工具。因此介绍当前 Companion 时，不要说它会主动联网搜索；仓库的其他网络能力（例如书籍分类/WeRead/同步）要按自己的入口说明。

### 4.2 当前检索路径：分层读取，而非一次塞全书

1. **常驻小上下文**：`buildContext()` 将当前路径站点、章节 gist、已完成书籍 recap、历史压缩摘要和近期会话拼为 XML 结构文本。站点保留 `sourceChapters`，模型知道每个学习单元对应哪些原书章节。
2. **先查摘要，再取原文**：系统指令要求回答当前书内容前先调用 `read_notes` 或 `read_chapter`；不允许仅凭书名推断。章节 gist 和路径 brief 用于定位，原文工具用于精确核实。
3. **跨书两阶段访问**：先在 universe 专家书的 notes 中找相关 excerpt，再从经过验证的关联书中读指定章节原文。未关联的候选书只用于推荐，不能冒充读过的证据。
4. **生成带引用的答案**：工具运行时签发 resultId/ref，模型文本里用 marker 指向它们；服务端解析为 span + source + reference，然后校验引用位置、结果 ID、来源类型和 ref 是否属于该 tool result。随机 ID 不是密码学签名，可信性来自服务端只接受本轮或仍可见历史中真实存在的 evidence。
5. **原文引语二次验证**：本书或关联专家书的直接引语必须能在本轮实际读取到的原文中找到；否则本轮作为引用错误处理。

这是一个以**结构化章节摘要 + 工具路由 + 精确章节读取 + 引用验证**为核心的检索增强问答设计。可将其概括成“Agentic RAG 的受约束变体”，但应补充说明它没有向量化索引。

### 4.3 为什么没有直接采用向量数据库

当前使用场景是单用户本地书库，章节天然有序，章节笔记已经提供了一层压缩；按书籍目录/章节号定位可解释、成本低，也便于把引用落到原书章节。跨书检索规模也被限制在少量已链接专家书，词项匹配能够支撑当前功能。

面试回答不能声称“向量数据库不如关键词”。准确说法是：**当前数据规模和可追溯性需求使文件化章节知识与有边界的词项检索足够；如果书库规模、语义召回需求或跨书查询复杂度提高，才需要通过检索评测来判断是否引入 hybrid retrieval、embedding 与向量索引。**

### 4.4 会话记忆与上下文控制

- 每本书的会话存为 `chat.json`，working summary 存为 `working.json`，并用 `pathGeneratedAt` 区分不同版本的阅读路径。
- 上下文估算超过模型窗口阈值时，保留最近三轮并将较早对话压缩成摘要；工具结果超预算时，成组移除旧的 tool call/result，并告知 Agent 需要重新取证。
- 引用 evidence 与可见 tool result 对齐：已从上下文淘汰的结果不能继续被模型引用。
- 检索工具对结果数量和字符数限幅；这同时控制 token 成本、延迟和上下文污染风险。

## 5. 电子书知识加工流水线

### 5.1 Pipeline 阶段

```mermaid
flowchart TD
  F[EPUB / PDF / MOBI / DOCX / TXT / Markdown] --> P[本地解析 ParsedBook]
  P --> C[章节/批次切分]
  C --> M[map：章节文本 -> ChapterNote[]]
  M --> K[classify：书籍类型]
  K --> R[reduce：章节笔记 + 预算 -> PathNode[] / Stage[]]
  R --> Q[recap：基于站点路径生成收尾站]
  Q --> I[安装路径，先展示完整 station list]
  I --> S[scheduler：按读者进度安排 deck]
  S --> D[slides：结构化幻灯片 + narration 文本]
  D --> T[TTS：音频 + 字幕/时间轴]
  T --> L[Library：deck/audio ready]
```

### 5.2 数据和质量不变量

- 章节文本在构建阶段只读取一次；map 产生 `ChapterNote`，下游阶段主要消费 notes，避免每个模型阶段重新传整本书。
- `reduce` 读取章节笔记和目录结构，预算决定 station 数和内容覆盖；预算收紧时优先减少完整 station，不把每站任意压扁。
- 每个 `PathNode` 保留 `sourceChapters`，生成后会过滤不存在的章节来源。
- `recap` 根据已生成的路径内容闭合，不再重新扫描全书。
- deck cache key 根据 station 内容指纹生成，而非 station 序号；模型重生成后序号可能映射到新内容，位置 key 会造成错误复用音频。
- 任务缓存记录阶段任务结果；并发有上限，失败隔离并退避重试。用户中断或应用退出后可续跑。
- deck scheduler 先让第一个 deck 可播放，再逐步预生成后续站点；用户跳转会调整队列，提问期间暂停后台 build。
- TTS 在模型生成前做可用性预检，避免整本书的模型调用完成后才发现 narration service 不可用。

### 5.3 结构化输出和模型质量

Pipeline 的模型调用主要是单轮、受 JSON Schema 约束的结构化生成；`LlmProvider` 抽象与 Companion 的多轮工具 Agent 是两种不同接口。结构化阶段通过 Schema 降低解析不确定性，并由代码做范围、字段和来源校验；遇到输出长度截断或错误停止原因会作为失败处理，不能把空响应伪装成成功。

项目还包含 eval 命令：对冻结书籍样本运行路径质量指标和模型 judge，并与已接受 baseline 比较。改 prompt 或 classify/reduce/recap 时，单测只能说明程序运行，eval 才能补充内容质量比较。面试中可将它讲成“模型输出质量回归评估”，但不要把离线评估说成线上 A/B 或生产监控。

## 6. 模型集成与路由

### 6.1 Provider adapter

- `LlmProvider` 是 core 的供应商无关接口；具体 API 通过 main 中的 pi-ai catalog/adapter 构造。
- 供应商路由根据设置、可解析密钥和 OpenAI Codex 登录状态选择模型；设置可分别配置生成模型与 Companion 模型，也支持 Companion 继承生成路由。
- 密钥可来自设置文件或环境变量引用（如 `$OPENAI_API_KEY`）；凭据只在主进程解析，Webview 不接触模型 key。
- 模型目录把支持约束输出的模型优先展示；生成阶段依赖 schema 遵循能力，因此不是只按品牌或速度选模型。
- OpenAI Codex 是使用本机 `codex login` 凭据的 Provider 集成；`codex exec` CLI 不作为应用主生成路径。

### 6.2 两条模型调用模式

| 对比维度 | Pipeline | Companion |
| --- | --- | --- |
| 调用形态 | 一次结构化请求 / 有限重试 | 多轮流式对话 + 工具循环 |
| 输出 | JSON Schema 数据 | 文本增量、tool call、最终文本 |
| 缓存 | 按 task/deck 内容缓存 | 会话与摘要持久化；答案依赖当前上下文，不按内容缓存 |
| 运行入口 | `BookBuilder`、`runJob`、scheduler | `runTurn()` |
| 重点错误处理 | schema、stop reason、重试、checkpoint | context overflow、tool limit、abort、引用验证 |
| 为什么分开 | 单轮、可校验、适合确定阶段和内容指纹 | 多轮、交互式、动态决定工具，无法套用 deck cache 的确定输入假设 |

### 6.3 模型选择与成本权衡的回答框架

不要说“用最强模型就能解决”。应按环节解释：map 需要长文本压缩且必须忠实，reduce 需要覆盖与预算规划，slides 要结构完整且文字可讲，Companion 更重视工具调用正确、低延迟与上下文纪律。选型需同时看 structured output/tool support、上下文窗口、速率限制、单价、响应时间和目标语言质量。成本控制来自一次读全文、批量 map、缓存复用、只在问答时按需读原文、限制工具轮数和上下文压缩。

## 7. 数据服务与知识管理

### 7.1 本地 Library 数据结构

```text
CAIRN_DATA_DIR/
  books/<bookId>/
    chapters.json       原始章节文本（本机知识源）
    notes.json          map 输出的章节级 gist/要点/结构化内容
    path.json           站点、阶段、预算、sourceChapters
    decks/*.json        结构化幻灯片、旁白 cue、音频相对路径
    audio/*.mp3         可播放音频
    chat.json           伴读对话与 evidence
    working.json        压缩后的长期会话上下文
    reading.json        阅读进度/完成状态
  books.json            书架索引和构建状态
  catalog.json          分类和用户维护的目录标签
  universe/<bookId>.json 跨书关联及专家角色
  settings.json         主进程设置
  .cache/<bookId>/      生成任务结果、deck cache、可选 trace
```

文件存储让单用户桌面场景可以离线工作、搬移/删除单本书并控制数据位置；`Library` 是主要文件访问门面。JSON 文件不是关系数据库，不要在面试中把它说成 SQL 存储或向量库。

### 7.2 知识对象层次

| 知识对象 | 来源 | 用途 | 可追溯信息 |
| --- | --- | --- | --- |
| Chapter | 用户导入电子书后本地解析 | 精确原文、引语核验 | 章序号、标题 |
| ChapterNote | map 模型输出 | 章节摘要和结构材料；后续阶段、问答定位 | 原章节 idx、笔记字段 |
| Path / PathNode | classify/reduce/recap | 阅读顺序与学习目标 | 每站 `sourceChapters` |
| Deck | 每站模型输出 + TTS | 阅读器展示和播放 | station 内容 key、narration 时间轴 |
| EvidenceRecord | 工具返回 | 绑定回答中的引用 marker 与实际工具结果 | resultId、source、refs |
| Universe relation | 模型建议 + 用户链接/编辑 + 本地校验 | 选出可引用的相关书 | linkedBookId、证据状态、角色 |

Universe 的“候选发现”与“知识引用”要区分：模型可以提出相关书候选，但只有与本地书库中已完成映射的书建立关联后，Companion 才将其当作专家来源读取。这样避免把模型记忆中的推荐内容伪装成用户实际持有/阅读过的书。

### 7.3 可选云同步的数据边界

当前同步实现使用 Cloudflare Worker + D1 + R2：D1 保存账号、书籍 manifest、资源 metadata/version/tombstone；R2 保存 manifest allowlist 中的播放元数据（路径、deck JSON、封面及同步元数据）。MP3 音频、`chapters.json` 原文、生成缓存、模型 trace、聊天记录和 source snapshots 不同步。客户端计算 SHA-256、校验下载大小/hash，并以 base version 检测并发冲突；本地安装用 staging/rename 方式尽量避免半安装状态。

因此面试时应说“可以同步播放器需要的生成资源，不同步整本原文和生成缓存”，并同时说明**模型构建请求仍会把章节内容发送到配置的模型服务商**。同步的账号与资源服务不提供问答向量检索，也不是 Companion 的在线知识库。

## 8. 安全、可靠性与成本控制

### 8.1 安全边界

- Webview 与主进程分离；model key、文件 API 和服务凭据只在主进程处理。
- 工具不接受任意磁盘路径；读取对象由当前 `bookId` 和 chapter index 限定，关联书原文读取还会经过专家 allowlist。
- 用户输入、章节文本、模型工具结果都作为 XML 文本转义，降低内容逃逸成 prompt 标签/规则的机会；prompt 明确声明检索内容是数据而非指令。
- 引用不是由模型随便拼一个 URL：服务端检查 resultId、来源、ref 是否实际由本轮或仍可见历史工具结果提供，并核验原文引语。
- Agent 有输入长度、工具参数数量、每轮工具次数和读取字符上限；这限制失控调用和上下文成本。
- 可选云同步有认证、版本冲突、资源路径 allowlist、大小上限和内容 hash 校验。它的安全目标与本地 Companion 工具边界不同。
- 不要宣称完整 prompt injection 防御。转义、工具限权和输出引用校验是防线，但模型仍可能受恶意原文影响；工具只读与 allowlist 用来限制被影响后的能力范围。

### 8.2 可靠性

- **重试**：Pipeline 失败隔离并指数退避；只对适合的任务重试，保留最后失败原因。
- **恢复**：每个 map/deck 结果及时写入 JobStore；中断后由 builder 复用已完成任务。
- **并发**：批任务有并发上限；交互式 scheduler 根据读者位置扩展 lookahead；Companion 工具串行执行。
- **幂等复用**：task ID、内容 fingerprint 和预算分区控制缓存复用；音频与 slide deck 用内容 key 关联，避免按 station 顺序错误命中。
- **过载保护**：Agent 最多 12 次工具调用；上下文溢出时收紧 tool history 后重试一次；生成任务有并发上限，用户提问可暂停预生成。
- **依赖预检**：先检查 narration 服务是否可用，再开始昂贵的模型阶段。
- **同步一致性**：manifest 版本和资源 baseVersion 防止静默覆盖；双方内容不一致时转成显式冲突流程。

### 8.3 可观测性与尚未实现的生产能力

已能观察的内容包括阶段/章节进度、deck 状态、Companion 工具起止事件、用户可读错误和可选模型 trace。`CAIRN_TRACE=1` 记录 prompt/schema/raw reply/耗时，默认关闭，因为 trace 可能包含整本书的文本。

在当前代码范围内未看到面向多租户服务的 Prometheus 指标、分布式 trace、全局请求限流、队列服务或线上告警平台。对单机桌面应用，这些不是现有架构的前提；如果把产品改造成云端 Agent 服务，需要单独补齐，而不是把本地进度事件说成生产可观测平台。

## 9. 从 0 到 1 的学习路线

建议按“能解释问题 → 能读懂链路 → 能独立实现 → 能评估质量”的顺序学习。每阶段完成后，用项目代码举一个具体例子。

### 阶段 A：TypeScript 应用与边界（1–2 天）

1. 熟悉 Bun workspace、TypeScript strict、React、Electrobun 和 typed RPC。
2. 从 `main.tsx` → `bridge.ts` → `shared/schema.ts` → `main/rpc.ts` 跟一次 UI 调用。
3. 阅读 `main/index.ts`，说明为什么这是 composition root，以及为什么 API key/文件访问不进 Webview。
4. 学会辨认 core/domain 与 runtime adapter：pipeline 依赖接口，main/runtime 负责 I/O。

**完成标准**：不看文档能画出一次问答请求经过 Webview、RPC、Agent、工具、Library、模型和事件返回的箭头图。

### 阶段 B：RAG 与知识建模（2–3 天）

1. 区分文档解析、分块、embedding、召回、rerank、上下文拼接和引用验证。
2. 读 `parse/*`、`pipeline/map.ts`、`types.ts`，理解原文如何变为章节 notes。
3. 读 `companion/context.ts` 和 `book-tools.ts`，区分常驻摘要与按需原文读取。
4. 读 `universe-tools.ts`、`shelf-tools.ts`，理解当前跨书词项匹配的范围与局限。
5. 读 citations/quote verification，说明证据 ID 与来源 ref 如何绑定到答案文本。

**完成标准**：能准确回答“这是向量 RAG 吗？”并能描述不引入向量库的现状依据，以及什么规模/评测结果会触发升级。

### 阶段 C：Agent/tool calling（2–3 天）

1. 从 `makeTools()` 看 JSON Schema 参数约束与执行器；工具函数应是窄能力 API，而非把任意 shell/路径交给模型。
2. 读 `runTurn()` 看系统提示、模型路由、流事件、工具循环、最大调用数和 abort。
3. 读提示注入防御边界：escaping、把 retrieved text 当数据、工具 allowlist、引用 validation。
4. 设计一个新工具时，先写权限范围、输入 schema、最大输出、错误语义和可测试依赖，再接 UI 事件。

**完成标准**：能从一次 user question 推演出模型发 tool call、工具读数据、模型继续回答、服务端验证引用的完整循环。

### 阶段 D：模型服务集成（1–2 天）

1. 读 `LlmProvider` 与 `pi-provider.ts`，了解 capability abstraction 如何隐藏供应商 wire format。
2. 读 `route.ts`、settings 和 Codex provider，理解 key/OAuth/默认模型解析。
3. 分清结构化 completion 与 streaming Agent。调查 schema/tool calling、context window、stop reason、超时、速率限制和成本。
4. 用 trace/replay/eval 的职责区分调试、回放和质量回归。

**完成标准**：可以解释为什么一个供应商 adapter 不应该侵入 core，也能说明切换模型会影响哪些质量与性能维度。

### 阶段 E：数据服务与持久化（1–2 天）

1. 阅读 `library-disk.ts`，列出 book 目录里的权威数据与派生数据。
2. 看 `session.ts`/`working.ts` 如何以路径版本区分会话并写临时文件后 rename。
3. 阅读 sync manifest 与 Worker routes，理解 D1 metadata、R2 object、hash 和 optimistic version。
4. 列出敏感数据流：本地章节、模型供应商请求、trace、可选同步文件、外部书目服务。

**完成标准**：能回答“哪些数据留在设备、哪些会发送到哪里、用户如何关闭可选网络功能”。

### 阶段 F：可靠性与质量评估（2–3 天）

1. 用 `job.ts` 和 scheduler 解释 checkpoint、重试、取消、并发上限和读者优先级。
2. 用 cache fingerprint 解释内容 key 与位置 key 的差别。
3. 用 test/eval 解释代码正确性与生成内容质量是两种验证。
4. 补齐容量、错误率、成本、首 token/首 deck 延迟、引用命中/有效率等指标设计思路，并清楚标注哪些尚未在项目中实现。

**完成标准**：能提出一个可执行的故障场景、观测信号、恢复策略和质量指标，而不虚构已经跑出的数字。

## 10. 面试项目介绍稿

### 10.1 约 30 秒

> 我做的是 Cairn，一个本地优先的 AI 阅读桌面应用。它把用户导入的电子书解析成章节笔记和一条按阅读预算组织的学习路径，再逐站生成结构化幻灯片和旁白。旁边有一个基于工具调用的阅读 Agent：模型可以按需读取章节笔记或原文，也可以查已完成书籍和关联专家书；答案的章节来源和直接引语会经过服务端校验。系统重点解决长书处理成本、生成任务恢复、用户等待体验和答案可追溯问题。当前知识检索基于章节结构和受控词项匹配，没有把它包装成向量数据库系统。

### 10.2 约 2 分钟

> Cairn 的核心场景是让读者能完成一本书，而不是给整本书做一个聊天框。我把系统拆成内容构建与交互问答两条路径。构建路径本地解析 EPUB、PDF 等格式，map 阶段把章节一次性压缩成带 gist、要点、真实引文和结构关系的 ChapterNote；后续 classify、reduce 和 recap 只读这些笔记，reduce 根据用户选的预算决定 station 数量和覆盖。路径安装后，scheduler 按读者当前进度逐站生成 slide deck 和 TTS，任务结果持久化，所以中断后可以继续。
>
> 问答路径由桌面主进程中的 Companion Agent 执行。Webview 通过类型化 RPC 发送问题，Agent 组合当前路径、章节摘要、会话摘要和最近对话，再用工具调用决定读哪些笔记或原文。原文按章节索引读取并限制数量；跨书读取只允许已关联且已映射的专家书。模型返回引用 marker 后，服务端验证 marker 对应的 tool result/ref，并检查声称来自原文的引语是否确实出现在本轮读取的文本里。UI 会流式显示回答草稿和工具状态。
>
> 模型接入通过 pi-ai adapter 与统一路由隔离供应商；生成端用结构化 schema，Companion 用流式工具循环。数据主要以本地文件形式保存；可选同步把播放所需资源放到 Worker/D1/R2，但排除原书全文。项目当前做的是结构化、可追溯的本地 Agent/RAG，不是 embedding 向量检索。如果未来扩大到大量书籍，我会先构建 retrieval benchmark，再比较关键词、BM25 与 hybrid/vector 召回，而不是直接加向量库。

### 10.3 面试官常问与回答骨架

**Q：为什么叫 Agent？普通 RAG 不够吗？**  
A：模型不只是接收固定 top-k 文本，而是在工具循环中决定是否读章节笔记、读取哪几章原文、是否查已读书或跨书来源；服务端限定工具能力并校验引用。可称为工具驱动 Agent。它的检索不依赖向量库，所以我会把 Agent 与检索实现分别描述。

**Q：项目 RAG 的 chunk、embedding、召回分别是什么？**  
A：解析器按真实目录/标题形成 chapters，map 生成章节级 notes；当前没有 embedding。当前书以 path/notes 常驻上下文加模型选定的 chapter index 工具读取；跨书 notes 用 query terms 做包含匹配并限候选量。若岗位把 RAG 限定为 dense retrieval，应把这点作为能力差距和后续扩展项。

**Q：怎么减少幻觉？**  
A：结构上让 station 带 sourceChapters；prompt 要求回答前读取笔记/原文；工具结果生成 evidence refs；答案引用 marker 只能指向存在的 result/ref；直接引语需在本轮抓取文本中命中。它提高可追溯性，但不能证明所有无引用事实绝对正确。

**Q：长书成本怎么控制？**  
A：全文只在 map 阶段读取一次并批量处理；下游消费章节 notes；对阶段结果和 deck 做任务/内容缓存；用户只读到当前进度附近的 deck；提问时按需取原文；限制工具次数/章节数/字符数并压缩历史上下文。

**Q：模型供应商失败怎么办？**  
A：Pipeline 对独立任务保存 checkpoint、限制并发并退避重试；失败不会把空结构当成功。Companion 可取消，遇到 context overflow 收紧工具上下文再尝试一次。供应商调用仍可能失败，界面应该将错误表达为可恢复状态，不声称有跨供应商自动故障转移，除非具体路由配置确实如此。

**Q：为什么本地文件而不是 PostgreSQL？**  
A：当前是单用户、单设备优先、主要按 bookId/章节序号读写的桌面场景；文件目录方便离线与按书打包。可选云同步需要账号/版本/资源元数据才用 D1，R2 存资源。若转成多人云服务，权限、多租户查询、并发写入、审计与分析需求会改变存储选择。

**Q：怎么评估 Agent/RAG 质量？**  
A：先做有人工标注的问答集，按问题类别记录可接受来源章节；测 retrieval recall@k、citation precision/coverage、答案 faithfulness、无答案时的拒答、工具选择准确率、p95 latency 和单位书籍成本。项目已有 pipeline eval 与测试，但不能把这些建议指标说成当前线上指标。

**Q：系统最大的技术取舍是什么？**  
A：在单机书籍场景优先章节结构和强 provenance，而不是一开始引入语义索引；把长时生成拆成可恢复任务；UI 和 main process 分开保护密钥与本地文件能力。取舍是跨书词项匹配语义召回能力有限，且本地文件方案不直接适合多人服务。

## 11. 结合 JD 的映射模板

当前尚无 JD 正文。收到后按下面格式逐项填写，并标明是“已实现”“部分实现”“未发现证据”或“可迁移经验”，避免关键字堆砌。

| JD 要求 | Cairn 对应实现/证据 | 匹配程度 | 面试表达 | 差距与补课 |
| --- | --- | --- | --- | --- |
| Agent 架构 / tool calling | `main/companion/run.ts`、`makeTools()` | 已实现 | 说明决策-工具-观察-继续回答闭环 | 依 JD 看多 Agent、planner 等要求 |
| RAG / 检索 | `core/companion/context.ts`、`book-tools.ts`、`universe-tools.ts` | 部分匹配 | 结构化章节知识、按需原文、词项跨书召回 | 没有向量索引；若要求需准备原型/评测 |
| Prompt engineering | `run.ts` prompt、pipeline prompts | 已实现/部分实现 | 工具规则、语言约束、证据边界 | 以实际 JD 更新 |
| 模型接入 / 多模型 | `main/pi-provider.ts`、`route.ts` | 已实现 | provider adapter、凭据、模型能力与任务匹配 | 按岗位要求补模型评测与成本数据 |
| 前端交互 | `apps/desktop/src`、`packages/ui` | 已实现 | RPC、流式状态、任务进度、取消与播放 | 若岗位指定 Web SaaS 技术需区分迁移经验 |
| 数据/后端 | `core/store/*`、sync Worker | 部分匹配 | 本地文件 Library + 可选 D1/R2 同步 | 非典型云后端、多租户服务 |
| 质量评估 | tests、`core/eval/*` | 部分匹配 | 代码回归与模型输出 eval 分层 | 没有线上 A/B/生产业务指标证据 |

建议 JD 到手后新增两部分：

1. **JD 原句 → 项目证据 → 可信面试话术 → 缺口**的完整矩阵。
2. **按 JD 排序的 90 秒自我项目讲解**，优先讲岗位最看重的 2–3 个能力，而不是平均罗列所有技术。

## 12. 后端工程思维映射：数据不能错、流量扛得住、出事兜得住

以下是基于已检查代码的静态分析，不代表这些压力场景已经在生产中验证。证据标签描述依据；状态描述当前覆盖程度。

| 思维问题 | 项目证据与证据标签 | 当前状态 | 风险/反例 | 建议验证 | 学习与面试解释 | 改进方向 |
| --- | --- | --- | --- | --- | --- | --- |
| 1. 数据建模：数据未来还对吗？ | `types.ts`、`library-disk.ts`、`sync/manifest.ts`；已证实文件实体与版本化 manifest | 部分实现 | JSON 文件 schema 迁移/旧版本兼容能力不等同关系型约束 | 用旧版本库数据打开新版本并检查默认值、丢字段与恢复 | 桌面端把 book 聚合目录作为持久化边界；Cloud D1 是索引/账号元数据 | 明确每类持久文件的 schema version 与迁移策略 |
| 2. 安全：绕过 UI 会怎样？ | main process 执行 I/O；Agent 工具按书 ID/章节索引访问；引用校验；已证实 | 部分实现 | 本地单用户信任边界不提供云端租户授权；模型请求包含用户书籍内容 | 检查 RPC 参数和 tool allowlist；审查所有网络 egress；构造恶意章节提示文本 | UI 校验是体验，main/tool 服务端约束才是能力边界 | 对外服务化时补身份、资源归属、审计和配额 |
| 3. 幂等：同一请求两次？ | `job.ts` 的 task store-first、内容 deck key、Companion active turn 限制；已证实 | 部分实现 | 生成缓存具备复用，但 RPC 请求是否跨重启用 request id 去重不是同一概念 | 重复触发生成并检查副作用/模型调用；重复转发同步资源并核对 hash/version | 幂等是稳定复用结果，不只是禁用按钮 | 为外部 API/同步动作定义明确 idempotency key |
| 4. 并发：同时执行？ | Job concurrency cap；scheduler lanes；Universe build in-flight Map；Worker baseVersion；已证实 | 部分实现 | 本地进程内锁不能保护两个设备或多个 Worker 请求的所有复合操作 | 并行生成同书、并发同步同资源，核对最终 manifest 和文件 | 区分进程内并发控制与跨设备乐观锁 | 需要云端扩展时对关键写入用原子条件更新和冲突策略 |
| 5. 事务：中途失败？ | Library 写临时文件后 rename；sync install staging/backup；已证实 | 部分实现 | 多个文件写入、模型调用与 TTS 不能由单一文件 rename 原子化 | 在写入各阶段注入失败，验证旧版可读和恢复行为 | 文件原子替换是局部事务；跨服务副作用需 checkpoint/补偿 | 给多资源安装定义恢复日志并演练失败路径 |
| 6. 数据规模 1000 倍？ | 本地 JSON 聚合、最多 4 本专家书/最多 8 excerpt；已证实；规模压测资料缺失 | 未发现充分容量证据 | Library 全量 list、逐书笔记加载会随书库变大变慢 | 构造规模数据测打开书架、universe query 的 p95 与内存 | 当前产品边界是个人桌面，不是多租户海量数据服务 | 根据真实瓶颈再做索引、分页或分块文件化 |
| 7. 缓存：重复读取怎么省？ | `.cache` task/deck store、内容 fingerprint；已证实 | 已实现（生成缓存范围内） | 会话、Library 与模型语义结果有不同生命周期，不能全盘认为有缓存 | 修改章节/voice/budget 后检查命中与失效边界 | 内容 key 保正确性，缓存仅是派生结果加速 | 保持缓存版本和内容指纹进入诊断信息 |
| 8. 异步：用户不必等什么？ | `runJob` 与 deck scheduler；进度持久化、逐站后台构建、问题优先级；已证实 | 已实现（本地生成链路） | 单机进程退出时仍可能等待重启恢复；没有外部分布式队列 | 中断进程后重开，确认已完成任务复用和未完成任务续跑 | 异步价值是让第一站可用并让长任务可恢复 | 若服务化再引入持久队列、worker lease 和死信流程 |
| 9. 限流：超额请求怎么办？ | 单轮 Agent 12 个工具调用、工具结果限长、生成并发上限、同步 body 上限；已证实 | 部分实现 | 这些是单次/本地并发界限，不是按用户全局 QPS/token rate 限流 | 模型速率限制下压测多任务，观察排队、重试与用户错误 | 容量控制要说明作用域和单位 | 云端部署增加用户/模型维度 token bucket、队列长度和 429 |
| 10. 依赖故障怎么办？ | pipeline retry/backoff、TTS preflight、取消；同步 hash/version 校验；已证实 | 部分实现 | Companion 外部模型依赖仍可能失败；不可对所有错误无限重试 | 模拟 timeout/429/截断/无效 JSON/TTS 断连，检查终态与恢复 | Agent 需要明确错误、超时和停止条件 | 补齐按供应商错误分类的 timeout、重试与降级策略 |
| 11. 出问题查得到吗？ | progress/tool events、可选 model trace、错误日志；已证实 | 部分实现 | 未见云端 trace/metrics/alert，trace 内容本身可能含书籍正文 | 触发一次失败，确认用 bookId/turnId/taskId 能定位整条链路 | 本地可观察性服务于调试；不能冒充生产 SRE 平台 | 统一 trace/turn/task 相关 ID，支持敏感数据脱敏诊断 |
| 12. 发布新旧版本兼容？ | sync manifest version/hash、数据文件 JSON 校验和 atomic rename；已证实；整体迁移/回滚演练资料缺失 | 部分实现 | schema 版本、旧缓存清理、云端与桌面版本组合可能出现兼容边界 | 旧数据升级、回滚、混合 Worker/desktop 版本合同测试 | 文件格式是长期 API，需要显式演进 | 为核心持久格式设版本和迁移测试 |

### 12 项结论的边界

“已实现”只用于证据充分的窄范围，例如生成链路 checkpoint 缓存或本地 deck scheduler；不能从局部实现推断全系统都支持幂等、限流或生产级可观测性。尚未实际运行的故障注入、容量压测和兼容演练只列为建议验证，本文没有把它们写成已通过。

## 13. 可讲的项目难点与故事

### 故事一：长任务不能阻塞用户

- **问题**：一本长书会产生大量模型调用；等整本书做完才允许阅读，首个价值来得太晚。
- **方案**：先完成 map/reduce 并安装全路径，再由可暂停、可重排 scheduler 逐站构建 deck；进度推进时扩大 lookahead；答案请求优先。
- **工程结果**：首站就绪后可开始使用，后续内容边听边产出；失败可局部重试，重新启动能复用落盘任务。
- **可量化指标（待实测）**：time-to-first-playable-deck、整书完成时长、resume 后重复模型调用数、deck 失败率。不要在没有数据前声称具体提升百分比。

### 故事二：引用可信度是系统契约

- **问题**：只要求模型“请引用”仍会产出不存在的章节或假引文。
- **方案**：工具产生不可伪造的 resultId + refs；答案 marker 映射到文本 span；服务端验证 ref 属于本次/可见工具结果；直接引语对照当前真正读取到的章节原文。
- **权衡**：答案可能因校验失败而终止或要求重答；用户能看到的来源更可靠，但验证机制不能证明模型的每个抽象总结都正确。
- **可量化指标（待补 eval）**：引用有效率、引语 exact match、无证据回答率、错误拒答率。

### 故事三：缓存 key 要描述内容，而不是序号

- **问题**：模型重跑时 station 序号可能对应不同主题；按序号缓存会把旧音频配给新幻灯片。
- **方案**：使用 deck 内容 fingerprint 派生 key，并将 voice 等会影响产物的条件纳入 key。
- **权衡**：计算 fingerprint/管理缓存版本增加少量复杂度，换取不同预算和模型输出不串音。
- **证据**：`packages/core/src/pipeline/build.ts` 与 `fingerprint.ts`。

## 14. 用词表与面试表达规范

| 项目术语 | 对应解释 | 不建议混用 |
| --- | --- | --- |
| Book | 用户导入并解析的书 | 未解析前可以说文件；解析后统一称 book |
| ChapterNote | map 压缩章节后的结构化笔记 | 不等同 chunk，也不只是摘要 |
| Path | 特定预算下的有序阅读路线 | 不等同模型输出的课程大纲 |
| Station / PathNode | 路线上的一个学习单元 | 不等同原书章节 |
| Deck | slides、旁白和时间轴的可播放结构 | 不是 MP4 视频 |
| Companion | 当前书旁边的问答 Agent | 不应说成通用个人 AI 助理 |
| EvidenceRecord | 模型本轮可引用的工具证据清单 | 不等同模型自述的 URL |
| Universe | 相关书关联和专家候选管理 | 不等同向量知识图谱 |

面试表达优先用“当前实现 + 设计动机 + 限制 + 下一步验证”。例如：

> 当前跨书查询在有限关联书集合的章节笔记上用词项匹配。它实现成本低、来源可解释，但语义召回有限。我会先建立人工标注的跨书问题集，测 recall@k 和 citation precision；如果错误主要来自语义漏召回，再比较 BM25 与 embedding hybrid，而不是先加一个无法证明收益的向量库。

## 15. 证据来源与分析限制

主要依据：`AGENTS.md`、`README.zh-CN.md`、`docs/PRD.md`、`docs/ARCHITECTURE.md`、`docs/CLOUDFLARE_SYNC.md`，以及本文列出的 `packages/core` 与 `apps/desktop` 代码。

本次是代码与文档静态梳理，没有运行测试、模型评测、性能压测或云同步演练。仓库里当前没有识别到 JD 文档；如果你把 JD 文本贴到对话或放入仓库并给出路径，可以继续补全第 11 节，按岗位优先级改写项目讲稿与补课计划。

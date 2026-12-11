# AI Agent JD 面试与学习指导：Cairn 项目映射

> 更新日期：2026-12-09  
> 用途：逐项理解目标 JD，沿 Cairn 的真实代码学习 Agent 工程原理，并整理成可信的面试表达。  
> 项目现状以当前仓库代码和 `docs/PRD.md`、`docs/ARCHITECTURE.md` 为准；更完整的产品全景见[《Cairn：AI Agent 项目学习与面试说明》](./AGENT项目学习与面试说明.zh-CN.md)。

**重要边界：**代码能够证明项目具备哪些机制，不能证明候选人个人承担了哪些职责。关于“主导”部分，请据实补充你负责的设计、实现、决策和交付范围。本文用“已实现 / 部分实现 / 未实现”标记项目能力，不将学习样例或规划冒充成 Cairn 现有功能。

## 1. JD 原文与核心要求速览

### AI Agent 的 JD

#### 任职要求

1. **学历与项目经验**：主导过 AI Agent / LLM 平台类项目。
2. **Agent 框架与编排**：具备完整 AI Agent 交付经验，精通主流 Agent 框架：LangChain / LangGraph / OpenViking / AutoGen；熟悉多智能体协作、Prompt 优化、DAG / State Machine 工作流编排、会话与异步长任务系统、记忆与上下文管理。
3. **长流程 Agent 工程**：具备有状态、可回溯、可中断恢复、可容错的长流程 Agent 构建经验；精通 State、Checkpointer 等工程设计；能够解决幻觉、死循环、上下文丢失、长文本割裂等行业共性问题；具备模块化、可编排 Skills 体系设计经验。
4. **RAG 全流程与调优**：精通 RAG 全流程与调优；熟悉向量库（Milvus / PGVector）、Embedding 模型、文档切分、混合检索、重排序、溯源校验等关键环节。

### 1.1 每个 JD 要点在 Cairn 中的匹配度

| JD 核心要点 | Cairn 中能直接指给面试官看的实现 | 匹配判断 | 面试要点 |
| --- | --- | --- | --- |
| 主导 AI Agent / LLM 平台项目 | Cairn 是完整桌面 AI 应用，含生成 pipeline、模型路由、Companion Agent、数据服务；不是通用 LLM 平台 | 项目交付：有代码证据；个人“主导”：需本人补充事实 | 说清自己从需求、架构、实现到交付负责的部分，不把应用说成平台 |
| LangChain / LangGraph / OpenViking / AutoGen | 当前运行时使用 pi-agent-core + pi-ai；未发现上述框架被 Cairn 采用 | 框架：未实现；工程概念有迁移性 | 讲清 Agent、检索、工具、状态和编排概念；不要声称精通未使用框架 |
| 多智能体协作 | Companion 是单 Agent + 多工具；没有 agent-to-agent delegation/team | 未实现 | 区分多工具与多 Agent；能设计何时值得拆分，以及通信/成本/终止条件 |
| Prompt 优化 | 系统规则、语言约束、XML 转义、结构化输出 schema、eval 基线 | 部分到较强 | 用证据边界、失败案例、质量回归说明迭代，不只讲“写 prompt” |
| DAG / State Machine | `runJob` 是可恢复的批任务状态机；deck scheduler 有优先级/暂停/重试；内容链路有固定阶段 | 部分实现；不是 LangGraph DAG | 讲清 pipeline 阶段图与异步任务状态机，不把它包装成任意 DAG 引擎 |
| 会话、长任务、异步 | `runTurn`、`chat.json`/`working.json`、JobStore、scheduler、RPC 进度和取消 | 部分到较强 | 对比会话记忆、任务 checkpoint 与运行时状态，它们解决的问题不同 |
| State / Checkpointer | JobStore 持久化任务结果；session/working 持久化对话；没有 LangGraph 式 graph checkpoint | 部分实现 | 讲明“任务结果恢复”已有，“任意图节点断点恢复”没有 |
| 幻觉、死循环、上下文、长文本 | 来源章节、工具边界、引语核验、12 次工具上限、压缩、map 批处理 | 部分到较强 | 用可验证机制回答，并指出仍不能保证所有事实都正确 |
| Skills 体系 | PRD 明确 `load_skill(name)` 未实现；现有是工具和 prompt 规则 | 未实现 | 说明 Skill 与 Tool 的区别，提出按需加载、版本和权限隔离的设计 |
| RAG 全流程 | 本地解析、章节 notes、工具读取、引用校验；跨书词项匹配 | 部分实现 | 这是结构化章节检索增强，不是向量 RAG |
| Milvus / PGVector / Embedding | 仓库无 embedding 和向量库调用 | 未实现 | 掌握索引数据模型、增量更新、召回评估与成本；不能谎称上线经验 |
| 混合检索 / 重排 | `consultUniverse()` 词项包含匹配，按命中词数排序；没有 BM25+dense 融合或 cross-encoder rerank | 未实现/仅有简单词项排序 | 解释 BM25、dense、RRF 与 rerank 各自解决的问题 |

下文按 JD 顺序展开：先看代码，再学原理，最后给面试表达和补课练习。

## 2. 要求一：项目经验——Agent 应用不等于 LLM 平台

### JD 原文

> 主导过 AI Agent / LLM 平台类项目。

### Cairn 的代码证据与原理

Cairn 是一个可运行的 AI 产品，而非孤立的聊天 demo。它把本地书籍处理、结构化生成、可追溯问答、模型路由、任务恢复和播放器接成一条用户链路：

- `apps/desktop/src/main/index.ts` 组装 process-scoped 依赖，是应用 composition root。
- `apps/desktop/src/main/rpc.ts` 暴露桌面 UI 请求入口；`apps/desktop/src/shared/schema.ts` 约束请求/事件数据。
- `packages/core/src/books/builder.ts` 协调加书、恢复和移除流程。
- `packages/core/src/llm/types.ts` 定义供应商无关的 `LlmProvider`，`apps/desktop/src/main/route.ts` 和 `pi-provider.ts` 负责模型路由与 adapter。
- `apps/desktop/src/main/companion/run.ts` 承载互动 Agent loop。
- `packages/core/src/store/*` 管理本地书库；`apps/sync-worker` 提供可选同步服务。

它属于**包含 Agent 能力的垂直应用**。通用 LLM 平台通常还要提供多租户、模型/提示词/工具配置管理、统一鉴权和配额、任务 API、评测与监控、团队治理等平台能力。Cairn 没有这些完整的平台边界，不能因为有模型路由就称作 LLM 平台。

“主导”是个人经历问题，仓库无法佐证。准备一个自己的责任矩阵：

| 责任类型 | 你实际负责的内容 | 可出示证据 |
| --- | --- | --- |
| 需求/产品 | 场景定义、用户痛点、需求取舍 | PRD、issue、需求讨论 |
| 架构 | 模块边界、数据流、模型/存储选型 | ADR、架构文档、设计决策 |
| 核心实现 | 你亲自实现的模块 | PR、commit、具体文件 |
| 交付 | 打包、发布、用户反馈、缺陷修复 | release、部署记录、反馈 |
| 协作 | 评审、拆分、协调与风险处理 | PR review、任务记录 |

### 面试说法

> Cairn 是我参与建设的 AI 阅读应用，核心不是把模型接进一个聊天框，而是把电子书处理、长任务生成、工具式问答、来源校验和播放器整合成可恢复的用户闭环。我负责的具体范围是【替换为真实职责】。它不是通用 LLM 平台；模型路由和结构化生成是应用内部能力，暂未覆盖多租户配额、统一模型运营等平台功能。

若你确实是主导者，可把第一句改为“我主导了……”，并用两三个具体决策证明，而非只用职位表述。

### 学习检查

- 能否在 60 秒内讲清用户问题、AI 介入点、非 AI 部分、结果和限制？
- 能否区分产品、Agent 应用、Agent 框架、LLM 平台？
- 能否准确划出自己的个人贡献，而不是把整个仓库的实现都认领为个人工作？

## 3. 要求二：Agent 框架、协作与工作流编排

### JD 原文

> 具备完整 AI Agent 交付经验，精通主流 Agent 框架：LangChain / LangGraph / OpenViking / AutoGen；熟悉多智能体协作、Prompt 优化、DAG / State Machine 工作流编排、会话与异步长任务系统、记忆与上下文管理。

### 3.1 先把四类工具分清

JD 把框架、编排和上下文基础设施列在了一起，但它们不是同一层：

| 名称 | 主要解决的问题 | Cairn 当前对应 |
| --- | --- | --- |
| LangChain | 模型、prompt、tool、retriever 等应用组件组合 | Cairn 用 pi-ai 做模型 adapter，用 pi-agent-core 做工具循环；没有 LangChain 依赖 |
| LangGraph | 用显式 state、node、edge 编排有状态 Agent/workflow，搭配 checkpointer 保存图状态 | Cairn 有阶段 pipeline、`runJob` 和 scheduler；没有 graph runtime 或 node-level checkpointer |
| OpenViking | Agent 的 context database，统一组织知识、记忆、资源和 Skills；它不是通用的 DAG 编排引擎 | Cairn 用文件 Library、会话档案和 working summary 分开保存；没有 OpenViking |
| AutoGen | 面向多 Agent/事件消息协作的框架 | Cairn 当前是一个 Agent 调用多个工具，没有 agent-to-agent 消息总线 |

**关注版本与维护状态：**截至本指南核对官方资料时，AutoGen 官方文档标明项目已归档、不再维护，并建议新项目从 Microsoft Agent Framework 开始。面试中遇到这条 JD，可诚实说明你理解 AutoGen 的 AgentChat/Core 概念，同时会确认团队指的是存量 AutoGen 系统还是新框架选型。不要把 AutoGen 与 Microsoft Agent Framework 当成同一版本/同一 API。[AutoGen 官方文档](https://microsoft.github.io/autogen/stable/index.html)

OpenViking 官方将自身描述为面向 Agent 的 context database，将知识、记忆和 Skills 组织在统一的上下文层。理解它时重点看上下文摄取、目录化组织、检索/按需加载与 Agent runtime 的集成；不要把它回答成 multi-agent orchestrator。[OpenViking 官方仓库](https://github.com/volcengine/OpenViking) · [OpenViking 官方站点](https://openviking.ai/)

LangGraph 的关键概念是 state graph 与持久化 checkpointer。编译时配置 checkpointer，并用 thread/session 标识恢复某个会话的状态；中断点可以等待人类输入后继续。Cairn 当前任务 store 能复用已完成任务结果，但不是同一个能力。[LangGraph 官方：Thinking in LangGraph](https://docs.langchain.com/oss/javascript/langgraph/thinking-in-langgraph)

### 3.2 Agent loop：Cairn 现有代码怎么工作

位置：`apps/desktop/src/main/companion/run.ts`。

1. `runTurn()` 校验 `bookId`、问题长度和当前 station，然后读取路径、章节摘要、设置、书架、会话与工作记忆。
2. 根据当前模型的 context window 估计上下文用量；需要时先压缩旧对话。
3. `makeTools()` 创建有 JSON Schema 参数约束的工具。模型不能传任意文件路径，只能传已校验的章节索引或有限 query。
4. pi Agent 根据当前问题和上下文输出文本增量或 tool call；工具串行执行，结果再交给模型继续推理。
5. `beforeToolCall` 计数，超过 12 次就终止；`finishTurn` 处理澄清问题结束条件。
6. `transformContext()` 在模型调用前成组裁剪旧 tool call/result；模型若仍报告 context overflow，缩紧预算并重试一次。
7. 最终回答里的 citation marker 被解析为文本 span；服务端检查证据是否存在、来源和 ref 是否匹配，再检查直接引语是否在本轮读取的原文中。
8. 对话与 evidence 写入 `chat.json`；过程通过 Companion 事件向 UI 报告 draft/tool/final/error。

**静态核对发现的待验证风险：**`packages/core/src/companion/types.ts` 的 `Source` 包含 `expert`，跨书工具也会创建 `source: 'expert'` evidence；但 `apps/desktop/src/main/companion/session.ts` 的 `validSession()` 当前只接受 `book/web/shelf`。因此带有专家书 evidence 的会话保存/重读可能触发 `corrupt_archive`。这需要作为一个具体回归场景验证并修正 schema；本次只记录在学习文档中，没有运行测试或修改代码。

关键原则：**模型提出动作，应用控制动作的合法范围。**工具 schema、每轮限制、文件访问函数、allowlist 和证据校验一起构成执行边界。Prompt 不能代替这些服务端约束。

### 3.3 多 Agent：项目没有实现，面试要会分析何时需要

Cairn 的一个 Agent 可以选择六种工具，这叫**单 Agent、多工具**，不是多 Agent。多 Agent 是多个具有独立职责/状态的 agent 通过消息、路由或共享任务状态合作。

只有这些情况可能值得拆分：

- 子任务可独立并行，且其输入输出契约稳定；
- 不同子任务需要不同模型、权限或上下文窗口；
- 单 Agent 工具选择已经通过评测证实是主要瓶颈；
- 需要独立审计、失败恢复或人工审批边界。

可能的阅读产品实验（不是当前实现）：

```text
question
  -> planner: 把问题分为当前书 / 跨书 / 需要精确引语
  -> retriever(s): 并行找候选章节，输出结构化 Evidence[]
  -> answerer: 只根据 Evidence 组织答案
  -> verifier: 查引用 span 和来源覆盖，不足则拒答/补取
```

每增加一个 Agent，就增加模型调用、延迟、状态/消息一致性、错误传播和调试成本。应先测单 Agent 的 tool selection accuracy、citation precision、延迟和成本；只有目标指标明显改善，才保留拆分。

### 3.4 DAG、State Machine 和异步长任务

Cairn 的生成不是一个任意 DAG 执行平台，但已包含两类可解释的控制流：

- **内容阶段**：parse → map → classify → reduce → recap → decks/TTS。依赖关系主要是确定的顺序，阶段结果落到本地 Library/cache。
- **`runJob()` 批任务状态机**：对每个 task 检查 store；已持久化的结果跳过；剩余任务按并发上限执行；失败按指数退避重试；每项成功立刻写 store；返回 failures 与 progress。
- **`startDeckScheduler()` 交互式状态机**：阅读路径已完整安装，deck 按读者的 station 调整优先级；可暂停、继续、重试失败项；读者提问时暂停后台生成。

```text
Job task: pending -> running -> persisted(done)
                      | retry/backoff
                      +-------------> failed
             cancelled -> stopped; successful task results remain reusable
```

与 DAG 的区别：状态机重点是合法状态及转移；DAG 重点是依赖拓扑。复杂 workflow 往往两者同时需要：图定义“哪些节点依赖哪些输入”，每个节点的任务状态机定义“排队、执行、重试、成功、失败、取消”。

### 3.5 框架的迁移学习方法

不要先背 API 名称。把 Cairn 现有机制抽象成框架无关接口，再分别做小练习：

```ts
// 学习用接口示意，不是 Cairn 现有接口
interface WorkflowState {
  jobId: string;
  bookId: string;
  stage: 'map' | 'plan' | 'deck' | 'done' | 'failed';
  completedTaskIds: string[];
  lastError?: string;
}

interface Checkpointer<S> {
  load(threadId: string): Promise<S | undefined>;
  save(threadId: string, state: S): Promise<void>;
}
```

用 LangGraph 做一条最小有状态图：`ingest → retrieve → answer → verify`；在 `verify` 后加入人工确认 interrupt；通过 checkpointer 保存 state；用相同 thread id 恢复。然后把它和 Cairn 的 JobStore 对照：图 checkpoint 保存状态/执行位置/恢复所需信息，JobStore 保存成功任务的结果供重跑复用。二者可能组合，但不应互相替代。

## 4. 要求三：长流程 Agent、状态、恢复与 Skills

### JD 原文

> 具备有状态、可回溯、可中断恢复、可容错的长流程 Agent 构建经验；精通 State、Checkpointer 等工程设计；能够解决幻觉、死循环、上下文丢失、长文本割裂等行业共性问题；具备模块化、可编排 Skills 体系设计经验。

### 4.1 把“长任务”分成两种状态

**A. 书籍生成任务状态（Cairn 的强项）**

- task ID 与输入任务对应；map 批次 ID 由章节范围确定。
- `JobStore.get()` 先加载已有成功结果，`put()` 每项成功后及时写入。
- `runJob()` 设置并发上限、最大尝试次数和指数退避；单项失败会被记录，不会丢掉其他已经成功的 task。
- scheduler 保存已生成 deck，调整待生成队列；停止后可由 builder resume。
- 这些实现构成**任务级 checkpoint / replay**，但没有保存一个通用 graph node 的完整执行栈和任意中间局部变量。

**B. 对话 Agent turn 状态（Cairn 的部分能力）**

- `session.ts` 把会话及 evidence 存在 `chat.json`，以 `pathGeneratedAt` 标记对应路径版本。
- `working.ts` 保存压缩摘要及 `retainedFrom`，与完整对话档案分离。
- `runTurn()` 接受 AbortSignal，错误时也尝试把用户问题和已收集的 tool messages 保存下来。
- 但正在执行中的 Agent/tool loop 并没有完整的 graph checkpoint：若应用在 tool call 中途退出，是否从精确节点继续并不等同于 LangGraph persistence。面试应称为“会话恢复 + 任务结果恢复”，不要称“任意 Agent 节点无损续跑”。

### 4.2 常见故障如何对应工程手段

| JD 提到的问题 | Cairn 已有的应对 | 原理 | 仍不能保证什么 |
| --- | --- | --- | --- |
| 幻觉 | prompt 要求先查 notes/text；路径带 sourceChapters；答案 citation 绑定真实 evidence；原文引语逐字检查 | 从提示约束走向数据契约和服务端验证 | 不能保证无引用的抽象总结全部正确；摘要本身也可能遗漏或误解 |
| 死循环 / 工具滥用 | 顺序工具执行、每轮最多 12 次、query/索引 schema 范围、澄清后结束 | 设定有限步预算与合法动作集合 | 仍需为超时、供应商重试和超预算设计可读错误 |
| 上下文丢失 | 完整会话留盘，working summary + 保留近期完整轮次；按完整 user turn 边界压缩 | 历史原件与模型工作集分离，避免半个 tool cycle 被截断 | 摘要压缩仍可能丢失细节；重要事实要能重新检索 |
| 工具结果淹没上下文 | 超预算时以完整 tool call/result group 淘汰旧结果，记录 evicted ID 并要求重新读取 | 淘汰内容后，模型不能假装仍记得结果 | 重新读取会增加一轮调用和延迟 |
| 长文本割裂 | parser 保留章节/标题；map 按批次读取；各章节 note 单独保存；下游消费 notes | 用结构边界做分层压缩，避免随意字符截断全书 | PDF 结构识别错误、超长单章、表格/跨章论证仍需专项处理 |
| 模型/网络失败 | 独立 task 失败隔离、有限重试/backoff、取消、已有结果复用 | 将任务副作用变成可恢复的细粒度单元 | 供应商长期不可用时仍会失败；无分布式任务队列/多租户调度 |
| 引用失配 | 验证 citation span/result/source/ref；只认可工具真的返回且仍可见的 evidence | 引用从语言字符串变成有类型、有来源的引用对象 | 有来源不代表推理一定正确；只校验引语和引用边界，不做完整语义蕴含证明 |

### 4.3 State 与 Checkpointer 的学习模型

一次可恢复执行至少要能回答：

1. **State 是什么？** 输入、当前阶段、完成的节点/任务 ID、产物引用、重试次数、待处理动作、错误和版本号。
2. **何时 checkpoint？** 成功完成有副作用的阶段之后；不能只在全流程结束后写一次。
3. **Checkpointer 存什么？** 可恢复所需的最小序列化状态，而不是模型整个内存；secret、巨型原文、未脱敏敏感信息不应无条件落盘。
4. **恢复如何保持幂等？** 节点有稳定 task key；先查已完成结果；外部副作用用幂等 key 或两阶段/补偿；状态版本能兼容升级。
5. **暂停和取消有什么区别？** pause 是保留状态并等待继续；cancel 是请求停止当前工作；失败需要记录重试策略；超时是自动终止的原因。
6. **如何回溯？** 保存状态快照、事件/运行记录、模型和 prompt 版本、工具输入输出的安全摘要、耗时与错误分类；原始全文 trace 要按隐私策略管理。

LangGraph checkpointer 是框架实现的一种机制；Cairn 的持久化结果和会话档案是手工实现的相邻概念。理解共同问题比死记类名重要。[LangGraph 官方持久化示例](https://docs.langchain.com/oss/javascript/langgraph/thinking-in-langgraph)

### 4.4 Skills 与 Tools 不是一回事

- **Tool** 是可执行能力：如读取两章、检索关联书。它影响系统能做什么，必须有权限边界、输入校验和副作用控制。
- **Skill** 是按任务加载的行为指南/流程知识：告诉 Agent 如何完成某类工作，可以组合 tools，但原则上不凭空扩张机器权限。
- **Prompt** 是本轮/角色的指令与行为规范；Skill 通常可按需装载，避免把所有领域规则每轮都放入上下文。

Cairn PRD 明确记录 `load_skill(name)` 尚未实现。当前有按 locale 的 prompt 文件、有工具 schema、有处理流程，但没有读者 Skill registry / loader / 版本管理 / Skill 编排 UI。面试应这样说明，不要把项目内的 Markdown 指南误说成运行时 Skills 功能。

**学习用 Skill 结构示意（不是现有格式）：**

```yaml
id: compare-arguments
version: 1
when: reader asks to compare positions across books
instructions: |
  Retrieve each book's position separately, cite each one, then label synthesis as your own.
allowed_tools:
  - consult_universe
  - read_universe_chapter
limits:
  max_tool_calls: 6
  max_books: 4
```

实现时 Skill metadata 先做轻量目录索引，匹配后只加载正文；allowed_tools 还需与系统 ACL 取交集，不能让 Skill 自己授予权限。校验 YAML/schema、版本、大小、工具白名单、prompt injection 与冲突优先级，并在 eval 中覆盖技能匹配和遵循率。

### 面试说法

> Cairn 的长任务工程主要体现在生成链路：每个章节批次/站点的结果都可持久化，`runJob` 有并发上限、失败隔离和退避，scheduler 可暂停和调整优先级，所以可以从已成功任务继续。会话侧把完整聊天档案与 working summary 分开，并在 token 压力下按完整轮次压缩。边界是它还没有 LangGraph 式任意图节点 checkpoint，也没有运行时 Skill registry；如果需要这两项，我会基于显式 state schema、持久 checkpointer 和受 ACL 限制的按需 Skill loader 扩展。

## 5. 要求四：RAG 全流程与调优

### JD 原文

> 精通 RAG 全流程与调优；熟悉向量库（Milvus / PGVector）、Embedding 模型、文档切分、混合检索、重排序、溯源校验等关键环节。

### 5.1 Cairn 当前实现到哪里

**已实现的知识链：**

```text
电子书 -> 本地 parse/章节 -> map 生成 ChapterNote
    -> path/sourceChapters -> Agent 构造常驻索引上下文
    -> 模型按需调用 read_notes/read_chapter
    -> tool result + EvidenceRecord -> 校验 answer citations/quotes
```

跨书方向：`consultUniverse()` 只查最多 4 本已关联专家书的 notes，将 query 切成词项（中文用相邻双字片段），统计在标题/gist/keyPoints 中命中的词项数，取前 8 个 excerpt。`recallReading()` 在已完成书籍的 station title/brief 上做类似匹配。

**未发现实现证据：**embedding 生成、向量数据库、BM25/倒排检索、dense+sparse 混合融合、cross-encoder reranker、独立 retrieval benchmark。PRD §7.5 提到向量检索未来的容量触发点，并标出 `ChapterLocator` / `ChapterRef` 是扩展接缝；这是规划/设计依据，不代表索引已实现。

所以当前准确定位是：**结构化章节知识 + 按需工具读取 + 简单词项召回 + 引用/引语校验。**它具备检索增强问答的若干关键工程边界，但不能称为完成 JD 所说的向量混合 RAG 全链路。

### 5.2 RAG 全流程原理与代码学习地图

| 阶段 | 应掌握的原理 | Cairn 对应 / 差距 |
| --- | --- | --- |
| 1. Ingestion | 文件解析、格式归一、结构保留、错误文件隔离、内容版本/hash | `packages/core/src/parse/*`；本地多格式解析已实现 |
| 2. Chunking | 按标题/段落/语义边界切分；限制 token；保留重叠/父子关系；记录 source span | 章节与 map unit 已实现；固定 token chunk + offset 体系不是现有 RAG 向量索引 |
| 3. Enrichment | 元数据、摘要、实体/主题、权限和来源信息 | `ChapterNote`、`sourceChapters`、catalog 有结构化元数据 |
| 4. Embedding | 选模型、维度一致、批处理、重试、模型版本、增量更新 | 未实现；应建独立 embedding adapter，别写进 UI 或核心 domain |
| 5. Indexing | 向量距离、过滤字段、索引构建/删除/重建、租户隔离 | 未实现；可比较 PGVector 与 Milvus 的运维/规模契合度 |
| 6. Query understanding | query 清洗、语言识别、改写、多子问题拆分、过滤条件 | 当前只有短 query 参数约束和简单 query terms |
| 7. Candidate retrieval | dense top-k、BM25/sparse、metadata filter、权限过滤 | 当前跨书是词项包含匹配；无 dense/BM25 |
| 8. Hybrid fusion | 用 RRF 或归一化分数融合 dense/lexical 候选 | 未实现 |
| 9. Reranking | cross-encoder/LLM 对候选与 query 做相关性精排 | 未实现 |
| 10. Context assembly | 去重、邻块扩展、token budget、来源排序、注入提示隔离 | 有结果数量/字符限制、XML escaping、上下文压缩；没有通用 top-k 装配器 |
| 11. Generation | 仅据 evidence 回答、无证据拒答、答案语言/格式、引用 marker | `run.ts` prompt 与工具循环已有相关约束 |
| 12. Grounding validation | 引用属于真实召回、span 有效、原文引语核验、claim-evidence 支持 | citations/quote 校验已实现；完整语义蕴含验证未实现 |
| 13. Evaluation/operations | Recall@k、MRR/nDCG、引用精度、faithfulness、延迟/成本、索引新鲜度 | pipeline 有 eval；尚无该向量 RAG 评测集与线上指标 |

### 5.3 Chunking：面试要能解释为什么不按固定字数一刀切

电子书有目录、章节、标题、段落、列表、表格、脚注和跨章论证。建议的 chunk record 至少包括：

```ts
// 学习设计示例，不是 Cairn 已存在的数据类型
interface KnowledgeChunk {
  id: string;                 // bookId:chapter:ordinal:contentHash
  bookId: string;
  chapterIndex: number;
  headingPath: string[];
  ordinal: number;
  text: string;
  startOffset?: number;
  endOffset?: number;
  contentHash: string;
  language: 'zh' | 'en' | string;
  embeddingModel?: string;
}
```

设计顺序：

1. 尽量先按真实 heading/paragraph/list/table 切分，不能让一个 chunk 横跨不相关章节。
2. 单个结构块过长时按句子边界再切；相邻 chunk 可少量 overlap，以减少论证断裂，但 overlap 会重复 token 和召回片段。
3. 存 `headingPath`、chapter index、位置和内容 hash，回答才能回链到原文，内容更新时也能增量重建。
4. 多语言必须选合适 tokenizer 和 embedding；中文字符数不等于 token 数。按目标 embedding 的 token 限制切分，而不是经验字数。
5. 父子检索可先用短 child chunk 召回，再扩展同章节 parent/相邻段落，解决小块缺上下文的问题。

### 5.4 向量库和 embedding 该怎么讲

Embedding 把文本映射到固定维度向量；query 和 chunk 向量在同一模型空间里比较 cosine/dot/L2 距离。**向量相似度只代表语义近似，不代表事实蕴含。**换 embedding 模型或维度通常需要重新生成并重建索引，必须把模型名/版本作为索引元信息。

| 方案 | 适合的取舍 | Cairn 若扩展时要考虑 |
| --- | --- | --- |
| PGVector | 已有 PostgreSQL，想把向量和 relational metadata/事务放一起，系统组件少 | 当前同步 Worker 用 D1，不是 PostgreSQL；需要独立服务或更换数据服务方案，不能把 D1 说成 PGVector |
| Milvus | 向量数据规模、并发检索、索引类型或向量专用运维需求更突出 | 增加独立部署、备份、权限、schema 与一致性管理；当前桌面产品规模不一定值得 |
| 当前本地 JSON + 词项 | 单用户、本地优先、章节有序、来源易解释 | 规模超过 PRD 假设或语义召回评测失败时再升级 |

面试要先讲使用规模、召回错误和运维约束，再讲产品选择；不要说“Milvus 一定快”或“向量库天然准确”。

### 5.5 Hybrid retrieval 与 rerank：不要把两个阶段混成一个

典型流程：

```text
query
  ├─ lexical/BM25 -> sparse candidates (top 50)
  └─ embedding -> dense candidates (top 50)
             -> filter tenant/book/ACL/version
             -> RRF merge + deduplicate (top 30)
             -> reranker score(query, chunk) (top 5-10)
             -> parent/context expansion within token budget
             -> answer + citations
```

- **BM25/lexical** 擅长专有名词、精确术语、编号、罕见词；中文需有明确 tokenizer/分词方案。
- **Dense retrieval** 擅长语义近义表达和不同措辞；可能错过编号/精确词，也可能召回主题相近但不支持答案的文本。
- **Hybrid** 用不同召回机制提高候选覆盖。RRF 可按排名融合，避免直接比较量纲不同的 BM25 分数与 cosine 分数。
- **Reranker** 只对较小候选集精排，成本比全库 cross-encoding 低；它不能找回第一阶段漏掉的候选。
- **引用校验** 检查来源对象和文本位置；还应评估 claim 是否真由证据支持。证据存在并不代表证据支持结论。

### 5.6 若给 Cairn 加向量 RAG，合理接缝和代码形态

PRD 已指出 `ChapterLocator` / `ChapterRef` 可作为章节定位扩展接缝。建议新增 `Retriever` 接口，保持 Companion 和存储实现解耦：

```ts
// 建议设计示例，仓库当前没有该接口
interface RetrievedChunk {
  chunkId: string;
  bookId: string;
  chapter: number;
  title: string;
  text: string;
  score: number;
  contentHash: string;
}

interface Retriever {
  search(input: {
    query: string;
    bookIds: readonly string[];
    limit: number;
    signal?: AbortSignal;
  }): Promise<readonly RetrievedChunk[]>;
}
```

`consult_universe` 可改成先调用 retriever 获取候选，再保留现有专家 allowlist 和 evidence refs；`read_universe_chapter` 仍承担原文核实。新增 ingest/index job 要有稳定 chunk ID、内容 hash、embedding model version、幂等 upsert 和删除旧版本能力。生成答案前仍由服务端创建 EvidenceRecord，而不是把向量库原始结果直接当最终引用。

**何时做这件事：**先构造代表性 query 集，标注相关章节；当前词项检索漏召回比例、书库增长、耗时和成本到达明确阈值，再比较 lexical、dense、hybrid。PRD 的规划阈值是约两百本已完成书籍/常驻索引约 6k tokens；这是当前产品的设计判断，不是通用行业定律。

## 6. Prompt、评测与安全：把“优化”变成闭环

Cairn 的 prompt 工程可以沿这些代码证据讲：

- `pipeline/prompts/en.ts` / `zh.ts` 按书籍语言选择提示；输出语言不依赖界面语言。
- map/reduce/slides 使用 JSON Schema 或后处理校验结构，避免“模型说它遵循了格式”就当成功。
- Companion 对当前书/notes 类型/引用要求/回答长度/来源边界有明确规则。
- `escapeXml()` 把用户内容、章节文本和历史对话作为数据编码后放入结构化 prompt；prompt 明确把工具结果视为不可信来源数据。
- `compactContext()`、`compactToolContext()` 和 `estimateTokens()` 管理上下文成本；已淘汰 tool result 不能继续成为新引用。
- pipeline 的 `eval/` 对模型路径输出做 code metrics 与 judge，和单元测试分工不同。

每次优化要遵循：

```text
定义失败类型 -> 固定评测集 -> 修改 prompt/tool/retrieval -> 跑同一评测集
  -> 对照基线 -> 检查逐书案例与安全/预算 guard -> 接受或回滚
```

建议问答/RAG 评测集分为：精确事实、跨章综合、精确引语、跨书比较、无答案问题、恶意提示文本、不同语言/扫描质量边缘。指标至少有 retrieval Recall@k、MRR/nDCG、引用有效率、引用覆盖率、答案 faithfulness、拒答质量、工具选择正确率、延迟和单问成本。每项都要有人工标注或可重复判定逻辑。

## 7. 14 天学习计划：每天产出一个可复述结果

| 天数 | 学习主题 | 代码/资料 | 当天产出 |
| --- | --- | --- | --- |
| 1 | 项目架构、主进程/渲染进程、RPC | `main/index.ts`、`rpc.ts`、`bridge.ts` | 一张系统图 + 30 秒项目介绍 |
| 2 | Tool calling 与 Agent loop | `companion/run.ts` | 画清模型、工具、观察、下一轮、终止的序列图 |
| 3 | 参数 schema、工具权限、安全边界 | `makeTools()`、`book-tools.ts` | 给一个新只读工具写 schema/权限/限额/错误表 |
| 4 | Prompt 结构、结构化输出、语言控制 | `pipeline/prompts/*`、`pi-provider.ts` | 拆解一个 prompt，列出输入、输出 schema、失败判定 |
| 5 | 会话与长期记忆 | `session.ts`、`working.ts`、`context.ts` | 说明 full transcript、working summary、retrieval evidence 的区别 |
| 6 | 上下文预算与压缩 | `compact.ts`、`tool-context.ts` | 手算 overflow 时保留什么、淘汰什么、如何重新取证 |
| 7 | State machine 与任务恢复 | `pipeline/job.ts`、`scheduler.ts` | 写状态转移图，区分 task checkpoint 和 graph checkpoint |
| 8 | LangGraph | 官方 tutorial + 一个最小本地 prototype | 做 ingest/retrieve/answer/verify 图并支持一次 interrupt/resume |
| 9 | Multi-agent 与 AutoGen/Microsoft Agent Framework | 官方文档；先理解 message/team/runtime | 用对照表说明 Cairn 单 Agent、多工具与多 Agent 的区别 |
| 10 | OpenViking 与 Agent context DB | 官方仓库/站点；研究 memory/knowledge/skills 分层 | 画一张与 Cairn 文件 Library、chat summary 的映射图 |
| 11 | 文档解析和 chunking | `parse/*`、`pipeline/map.ts` | 手工为一本章节结构复杂的书设计 chunk metadata |
| 12 | Embedding 与向量索引 | 选 PGVector 或 Milvus 做练习，不接入 Cairn 正式代码 | 写索引 schema、upsert/delete 和 top-k 查询流程 |
| 13 | Hybrid / rerank / provenance | `universe-tools.ts`、`citations.ts` | 给 20 个 query 做标注，比较关键词、dense、hybrid 的候选质量 |
| 14 | 面试模拟与总结 | 本文第 8 节 | 完成 2 分钟项目介绍、5 分钟架构追问、本人贡献清单 |

学习顺序建议：**先理解 Cairn 现有代码，再在独立练习中补框架和向量检索。**不要为了简历关键词把尚未验证的向量索引接入主产品；要通过评测证明新依赖解决了实际问题。

## 8. 面试表达素材

### 8.1 约 90 秒项目介绍

> Cairn 是一个 AI 阅读桌面应用。我把它理解成两条协作链路：书籍生成 pipeline 和 Companion Agent。生成侧在本地解析电子书，map 阶段把真实章节压缩成结构化 ChapterNote，后续根据阅读预算规划 Path 和 stations，再由后台 scheduler 逐站生成幻灯片与语音。每个任务结果都可持久化，失败有重试，已完成的任务可以复用。
>
> 问答侧是一个基于 pi-agent-core 的单 Agent 工具循环。它拿到当前路径、章节摘要和会话上下文后，可以选择读取指定章节笔记、原文或已关联书籍的内容。原文工具按章节索引和字符数限幅，跨书读取经过 allowlist。模型输出引用 marker 后，主进程会验证引用是否指向真实 tool evidence，并核对直接引语是否来自这轮读取到的文本。会话历史和 working summary 分开保存，超出模型窗口时保留近期轮次并压缩旧对话。
>
> 项目的关键取舍是优先利用电子书章节结构和 provenance，当前没有 embedding/向量库，也不是多 Agent 或通用 LLM 平台。跨书召回是有限范围的词项匹配。面对更大的语义检索需求，我会先建立标注集比较 BM25、dense 和 hybrid 的 recall 与引用精度，再决定是否加 PGVector 或 Milvus。个人在项目中的职责是【按实际情况补充】。

### 8.2 JD 四条逐项答题模板

**第一条：项目交付与主导**

> 项目目标是【真实用户问题】。我的负责范围是【模块/决策/交付】。最重要的技术取舍是【决策】，因为【约束】；最终用【可验证结果】判断有效。Cairn 是应用级 Agent，不把它包装成通用 LLM 平台。

**第二条：框架和编排**

> Cairn 当前用 pi-agent-core/piai，不是 LangGraph/AutoGen。Agent 主循环是【读上下文 → tool call → 执行 → 观察 → 继续/结束】；长生成任务由 JobStore 和 scheduler 管理。概念可以迁移到 LangGraph 的 StateGraph/checkpointer，但我会把当前实现与框架经验分开表述。多 Agent 目前没有实现，只有当评测证明并行专职角色改善召回/质量，才考虑增加。

**第三条：长流程工程**

> 生成任务通过稳定 task ID、持久化成功结果、有限并发和退避重试做到可恢复；对话通过完整 transcript + working summary 管理上下文。前者是任务结果 checkpoint，后者是会话记忆，不是通用图执行 checkpoint。幻觉主要靠来源绑定、有限工具权限和引用验证降低，不能声称被完全消除。

**第四条：RAG**

> 当前实现是章节结构化知识、notes/原文工具、受限跨书词项匹配和 provenance 校验；没有向量数据库、Embedding、BM25+dense hybrid 或 reranker。我掌握这些环节的设计方案，并会先用标注数据评估当前检索漏召回，再按结果对比 PGVector/Milvus，而不是把计划说成已上线。

### 8.3 高频追问

**问：Cairn 哪一部分算 Agent？**  
Companion 的模型能根据问题决定调用哪种工具、读取哪些章节，并根据工具观察继续或结束；有状态会话、工具执行边界和终止预算。Pipeline 则是有模型节点的任务工作流，不因此自动等于一个自主 Agent。

**问：`JobStore` 就是 Checkpointer 吗？**  
它实现了任务结果的持久复用，解决已完成工作不重复跑；不是通用图 checkpoint，不保存任意 Agent graph 的当前 node、待恢复调用和完整 state。概念相关但能力范围不同。

**问：项目如何防止模型编造引用？**  
工具端签发 resultId/ref；服务端检查 marker span、来源类型和 ref 归属；直接引语对照本轮读取的 chapter text。它能阻止不存在的引用对象和多数伪造引语，但不能证明每个综合判断都有充分逻辑支持。

**问：为什么没有向量库？**  
当前是个人桌面书库，章节目录和 notes 支撑按需读取；跨书候选集合受限，PRD 把向量化列为索引规模/语义需求达到阈值后的扩展。若 JD 明确要求向量检索，我会承认 Cairn 当前没有，并展示独立原型和评测设计，而不是夸大当前能力。

**问：Milvus 还是 PGVector？**  
先看现有基础设施、向量规模、过滤/事务、团队运维能力和成本。已有 PostgreSQL 且需要 relational metadata/事务时可优先评估 PGVector；向量规模或专用索引/吞吐需求明显时再评估 Milvus。必须用目标数据 benchmark latency、recall、更新成本和运维复杂度。Cairn 当前同步使用 D1/R2，不等于已具备 PGVector。

**问：混合检索怎么融合？**  
先做 lexical/BM25 与 dense 两路候选；同一权限/书籍过滤；用 RRF 或经过校准的分数融合；对小候选集做 rerank；最后扩展 parent/context 并按 token budget 装配。评估分阶段看召回、排序和最终 grounded answer，避免一个总分看不出瓶颈。

**问：怎样避免上下文摘要丢掉依据？**  
摘要只保存目标、偏好、结论、未解决问题和引用线索；原始 transcript 保留。被压缩掉的 tool result 不再作为当前证据，模型要引用时重新读取。摘要本身不是原文，不能被当作 quote source。

**问：如何决定拆多 Agent？**  
先确认任务确实有可独立的子目标、稳定的中间 schema 和可并行性；再测单 Agent 的错误类型。多 Agent 后分别评估质量、成本、延迟、失败恢复和调试难度。如果收益无法超过额外通信和治理成本，就保留单 Agent。

## 9. 学习练习与面试前交付物

优先做 4 个小练习，放在个人学习分支/独立 demo，不要将 demo 说成 Cairn 当前功能：

1. **LangGraph checkpoint demo**：一个有 `State`、四个 node、重试和 interrupt/resume 的最小图；重启进程后用同一 thread id 恢复。
2. **PGVector/Milvus 检索 demo**：导入 2–3 本公开文档，存 chunks/metadata/hash/model version，提供增量 upsert、删除与 top-k 检索。
3. **Hybrid evaluation notebook/script**：固定 30–50 个 query 和 gold chapter，比较 lexical、dense、RRF hybrid、rerank；输出 Recall@5、MRR、citation precision、p95 和单 query 成本。
4. **Skill loader design**：Skill 元数据索引、按需正文加载、schema/version 校验、tool ACL 交集、最大 token budget 和 prompt-injection 测试。

面试前准备这些证据：一张架构图、一次真实 Agent trace（脱敏）、一次失败恢复演示、一次 citation validation 示例、一个 retrieval 对比结果，以及本人负责范围的 commit/PR/设计证据。没有实际跑过的数字不要编造。

## 10. 代码证据速查

| 话题 | 仓库位置 |
| --- | --- |
| 项目组合根与依赖注入 | `apps/desktop/src/main/index.ts` |
| RPC / UI 事件契约 | `apps/desktop/src/main/rpc.ts`、`apps/desktop/src/shared/schema.ts`、`apps/desktop/src/bridge.ts` |
| Agent loop / Prompt / 工具上限 / 引用处理 | `apps/desktop/src/main/companion/run.ts` |
| 当前书 notes / chapter 工具边界 | `apps/desktop/src/main/companion/book-tools.ts` |
| 跨书词项匹配与 allowlist | `apps/desktop/src/main/companion/universe-tools.ts`、`shelf-tools.ts` |
| context 与会话压缩 | `packages/core/src/companion/context.ts`、`compact.ts`、`apps/desktop/src/main/companion/tool-context.ts` |
| 引用 ref 校验 | `packages/core/src/companion/citations.ts` |
| transcript 持久化 | `apps/desktop/src/main/companion/session.ts`、`working.ts` |
| 长任务状态机 | `packages/core/src/pipeline/job.ts`、`scheduler.ts` |
| 长书 map 与内容 key | `packages/core/src/pipeline/map.ts`、`build.ts`、`fingerprint.ts` |
| provider / model routing | `packages/core/src/llm/types.ts`、`apps/desktop/src/main/route.ts`、`pi-provider.ts`、`companion/model.ts` |
| RAG / Skills 产品边界 | `docs/PRD.md` §6.3–6.5、§7.5 |
| 既有整项目说明 | [`AGENT项目学习与面试说明.zh-CN.md`](./AGENT项目学习与面试说明.zh-CN.md) |

## 11. 当前结论

Cairn 最能支撑这份 JD 的部分是：**真实 Agent 工具循环、结构化 prompt/输出、有限权限的知识访问、会话上下文压缩、可恢复的长时生成任务、来源引用验证和本地模型路由。**

明确差距是：**没有 LangChain/LangGraph/OpenViking/AutoGen 集成，没有多 Agent 协作，没有运行时 Skills 系统，没有向量 Embedding/Milvus/PGVector/BM25 混合检索和 reranker，也不是通用 LLM 平台。**这些差距可以通过学习 demo 和评测原型弥补理解与展示，但只有真正实现并验证后才能写成项目经验。

## 12. 外部框架资料

- [LangGraph：Thinking in LangGraph（JS）](https://docs.langchain.com/oss/javascript/langgraph/thinking-in-langgraph) — state graph、checkpointer、thread persistence 与 interrupt/resume。
- [AutoGen 官方文档](https://microsoft.github.io/autogen/stable/index.html) — 当前官方页面注明项目归档，并引导新项目转向 Microsoft Agent Framework。
- [AutoGen Core concepts](https://microsoft.github.io/autogen/stable/user-guide/core-user-guide/index.html) — event-driven agent runtime、异步消息和分布式协作概念。
- [OpenViking 官方仓库](https://github.com/volcengine/OpenViking) 与 [官方站点](https://openviking.ai/) — 面向 Agent 的 context database，覆盖知识、记忆和 Skills 的上下文管理。

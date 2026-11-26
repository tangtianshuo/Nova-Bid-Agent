# Nova-Bid-Agent 技术架构设计与租户基础设施差距分析

> 本文结合**圣骏AI写标平台**竞品功能摸排结果（见 [竞品调研-圣骏AI写标平台功能文档.md](./竞品调研-圣骏AI写标平台功能文档.md)），以及 **Nova-Bid-Agent 现有工程底座**（`n-1` Monorepo + `system` + `tenant` 多租户与订阅底座 + `bid` 最小验证模块），输出面向生产级 AI 编标 SaaS 的技术架构分析与 8 大维度租户基础设施差距评估。
> **最新架构拍板（2026-11-26）**：已正式确定采用 **纯 NestJS / TypeScript 单栈（API + Worker 双进程同仓）+ 公有云多租户优先 + Phase 1 基建先行**，最终选型与实施设计详见 [ADR-102-纯NestJS单栈AI编标与中间件架构.md](../决策/ADR-102-纯NestJS单栈AI编标与中间件架构.md) 与 [多租户AI基建一期设计.md](../多租户/多租户AI基建一期设计.md)。

---

## 一、 总体技术架构设计

### 1.1 核心架构定调：模块化单体业务核 + Python AI/文档计算面

AI 编标平台同时具备两类截然不同的工作负载：
1. **强事务业务面**：多租户隔离、RBAC 权限、双池积分账本、项目/目录 CRUD、导出审批流、经营看板 —— 适合继续由现有 **NestJS 11 模块化单体（`server/`）** 承载，最大化复用已有底座（Guard 链、TypeORM 迁移、错误码、`CreditService`）。
2. **重计算 AI 与文档智能面**：招标文件/工程清单/CAD 图纸深度解析、OCR 与文档抽图、5000 页标书并发分章生成、RAG 混合检索、工程 5 大附表及横道图/网络图绘制、严格暗标 Word（OOXML）排版渲染与精确算页 —— 必须拆分为独立的 **Python 计算面（`ai-engine/`）**，原因在于：
   - 复杂文档解析（PDF 版面还原、表格抽取、`*ZF/*CF` 解包、CAD 解析）与精密 OOXML 暗标排版在 Python 生态远优于 Node.js；
   - 长耗时、高内存/CPU 峰值任务必须与主 API 进程隔离，避免拖垮业务接口或引发 OOM。

### 1.2 全景分层架构图

```mermaid
flowchart TB
    subgraph Client["客户端层 (web/ Vue 3 SPA)"]
        UI_Base["主框架: Vue 3 + Pinia + Element Plus + N1Table"]
        UI_Editor["标书工作台: Tiptap (ProseMirror AST) + PDF.js 原文对照"]
        UI_Viz["可视化: ECharts 看板 + 附表/横道图/网络图预览"]
        UI_Stream["通信: Axios (签名/JWT/X-Tenant-Id) + SSE 流式通道 + S3 分片直传"]
    end

    subgraph Edge["接入与网关层"]
        GW["Nginx / Traefik 网关\n(HTTPS / SSE 禁缓冲 / 大文件分片 / 租户级限流 / 域名路由)"]
    end

    subgraph CoreAPI["业务核心层 (server/ NestJS 11 模块化单体)"]
        Guard["全局 Guard 链\nSignature → JWT → TenantAccess → Permissions → Quota(静态+并发)"]
        Mod_Base["已落地底座模块\nsystem (九域RBAC) · tenant (多租户/订阅/双池积分)"]
        Mod_Bid["AI 编标业务模块群 (bid-*)\n项目方案 · 招标校对 · 目录树 · 章节/版本 · 附表 · 导出审批 · 知识库 · 看板"]
        Mod_Infra["租户横切基础设施\nDataScope(数据权限) · TenantConfig · Notification · StorageFacade · SSE Hub"]
    end

    subgraph Middleware["中间件与数据层"]
        PG["PostgreSQL 17 + pgvector + BM25\n(业务主库 + 租户逻辑隔离 + 向量混合检索)"]
        Redis["Redis 7 / Valkey\n(BullMQ 队列 · 分布式锁 · 热缓存 · 限流 · SSE Pub/Sub)"]
        OSS["对象存储 (MinIO / 阿里云 OSS)\n(/{tenantId}/ 前缀隔离 · 私有桶 + 预签名直传)"]
        LLM_GW["LLM 统一网关 (LiteLLM / One-API)\n(多模型路由 · 主备容灾 · Token 计量 · BYOK)"]
        DocConv["文档转换池 (Gotenberg / LibreOffice)\n(DOC/DOCX ↔ PDF 预览与精准算页)"]
        Obs["可观测性栈\n(OTel + Prometheus + Loki + Langfuse)"]
    end

    subgraph AIEngine["AI 与文档智能计算面 (ai-engine/ Python 3.12)"]
        W_Parse["文档解析 Worker\n(MinerU / Docling / OCR / 文档抽图 / 暗标规则抽取)"]
        W_RAG["知识库 RAG Worker\n(结构化切片 / Embedding / 租户强过滤检索 + Rerank)"]
        W_Agent["编标 Agent 编排器\n(评分点映射 / 目录规划 / 并发写章 / 工程附表 / AI文生图)"]
        W_Render["暗标排版渲染 Worker\n(Tiptap JSON → OOXML 样式引擎 / 甘特图&网络图绘制)"]
    end

    Client --> GW
    GW --> CoreAPI
    Client -.->|"Presigned URL 直传/下载"| OSS
    CoreAPI --> PG
    CoreAPI --> Redis
    CoreAPI --> OSS
    CoreAPI --> Obs

    CoreAPI <-->|"持久化任务队列 (TenantJobContext) / 回调"| Redis
    Redis <--> AIEngine
    AIEngine --> PG
    AIEngine --> OSS
    AIEngine --> LLM_GW
    AIEngine --> DocConv
    AIEngine --> Obs
```

### 1.3 核心长任务异步编排与流式交互链路

```mermaid
sequenceDiagram
    autonumber
    participant U as 浏览器 (Tiptap + SSE)
    participant N as NestJS API (server/)
    participant C as CreditService (PG事务)
    participant R as Redis (Queue + PubSub)
    participant P as Python AI Worker
    participant L as LLM 网关

    U->>N: 发起任务 (一键生成全篇/单章/附表/导出)
    N->>N: Guard链校验 (JWT + 租户订阅 + 数据权限 + 租户并发配额)
    N->>C: 预冻结积分 (Reserve/Freeze + 幂等键)
    C-->>N: 返回冻结流水号 creditTxKey
    N->>R: 投递持久化 Job (携带 tenantId/userId/tier/creditTxKey)
    N-->>U: 立即返回 taskId (HTTP 202)
    U->>N: 建立 SSE 订阅 (/api/bid/tasks/:taskId/stream)

    P->>R: 按套餐优先级拉取 Job (企业 VIP 优先)
    P->>L: 调用 LLM 流式生成 (透传 tenantId 计量)
    loop 实时流式推送
        L-->>P: Token Chunk / 章节进度
        P->>R: Publish 进度与流式片段 (channel: task:{taskId})
        R-->>N: Sub 转发
        N-->>U: SSE Event 实时渲染到 Tiptap
    end

    alt 执行成功
        P->>N: 回调完成 (实际 Token/字数 + 产物路径)
        N->>C: 核销实扣积分 + 多余冻结原路退还 (Settle)
        N-->>U: SSE 推送 COMPLETED
    else 部分/全部失败或超时
        P->>N: 回调失败原因
        N->>C: 按未完成比例幂等退还积分 (Partial/Full Refund)
        N-->>U: SSE 推送 FAILED + 退分提示
    end
```

---

## 二、 全栈技术栈选型设计

### 2.1 前端技术栈（`web/` 演进）

| 能力域 | 现有选型 | 新增/补齐选型 | 选型理由与业务契合点 |
| --- | --- | --- | --- |
| **基础框架** | Vue 3.5 + Vite 8 + Pinia + TS + Element Plus + `N1Table`（vxe-table） | 延续现状 | 已有完整 `--n1-*` token、多标签页、槽位系统、权限指令，保持一致性 |
| **标书正文编辑器** | 无 | **Tiptap v2/v3（ProseMirror）** | 1. 与竞品形态一致；2. 原生 JSON AST 文档模型，便于 AI 按节点局部重写、插入自定义工程附表节点、结构化版本 Diff，以及无损编译为 Word OOXML |
| **招标原文预览器** | 无 | **PDF.js（`pdfjs-dist`）** | 支撑 Step 2/3 左栏原文对照，支持书签跳转、缩略图、关键词检索、评分点原文高亮溯源；Word/`*ZF` 后端统一转 PDF 预览 |
| **流式接收与进度** | Axios（仅普通 REST） | **`@microsoft/fetch-event-source`**（支持自定义 Header 传 JWT 与 `X-Tenant-Id`） | 原生 `EventSource` 不支持自定义 `Authorization` / `X-Tenant-Id` 请求头，`fetch-event-source` 可无缝复用现有认证与跨租户代管机制 |
| **大文件上传** | 无 | **S3 Multipart 预签名直传组件**（基于 Uppy 或轻量分片封装） | 招标文件/CAD 图纸/历史标书动辄 100MB+，浏览器直传对象存储，不占 NestJS 内存与出口带宽 |
| **图表与工程图预览** | 无 | **ECharts 5**（项目看板）+ **SVG/Canvas 预览组件**（横道图/双代号网络图/场布图） | 满足经营看板环形图/趋势图及工程附表实时预览需求 |

### 2.2 业务后端技术栈（`server/` 演进）

| 能力域 | 现有选型 | 新增/补齐选型 | 选型理由 |
| --- | --- | --- | --- |
| **核心框架** | NestJS 11 + TypeORM + PostgreSQL 17 | 延续现状 | 严格遵循既有 Monorepo 工程化基座与 `migration:generate` 规范 |
| **队列与调度** | 内存 `AsyncTaskQueue` | **`@nestjs/bullmq` + `ioredis`** | 替换仅限日志的内存队列，承载长耗时 AI 任务、导出渲染、定时月度积分滚动兜底与死信重试 |
| **缓存与限流** | 无 | **`ioredis` + `@nestjs/throttler`（Redis Storage）** | 解决逐请求查库热点（缓存用户状态/权限/订阅快照），落地租户级 API/AI 并发限流 |
| **对象存储 SDK** | 无 | **`@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`** | 统一标准 S3 协议，零代码改动兼容 MinIO（本地/私有化）与阿里云 OSS / 腾讯云 COS |
| **实时推送** | 无 | **NestJS `@Sse()` + Redis Pub/Sub** | 轻量单向流式输出与进度广播，比全双工 WebSocket 更易穿透政企代理与负载均衡 |
| **模板/状态机/审批** | 无 | 轻量内部审批流引擎（基于状态表 + 版本哈希校验） | 支撑“技术标导出审批（增量字数 + 累计字数 + 变更失效）”与未来标书多级复核，无需引入沉重的 Activiti/Camunda |

### 2.3 AI 与文档计算面技术栈（新增 `ai-engine/`）

| 能力域 | 推荐选型 | 职责与核心场景 |
| --- | --- | --- |
| **服务框架** | **Python 3.12 + FastAPI + Celery（或 ARQ）** | 异步任务消费、内部 RPC/Webhook 回调、与 NestJS 共用 Redis 队列契约 |
| **文档解析与抽图** | **MinerU / Docling + PyMuPDF (`fitz`) + PaddleOCR + `openpyxl` + `ezdxf`** | 解析扫描件 PDF 招标书、保留复杂评分表结构、Word/PDF 文档自动抽图入库、解析工程量清单 Excel 与 CAD 图纸 |
| **Agent 编排** | **LangGraph（或轻量自研有向图状态机）** | 编排“暗标格式提取 → 评分点拆解 → 4策略目录规划 → 分章并发写作（注入全局一致性摘要） → 工程附表计算”长链路 |
| **RAG 检索重排** | **LlamaIndex 轻量组件 / 自研切分器 + BGE-M3 Embedding + BGE-Reranker** | 支持中英文及工程术语语义切片（保持表格/标题上下文完整），结合 PG 全文 + 向量混合检索 + Rerank 精排 |
| **Word 暗标渲染** | **`python-docx` + `lxml`（OOXML 底层操作）+ `docxtpl`** | 100% 精准控制暗标排版（1~6 级标题样式、Word 自动多级编号、目录域、四边距、黑白图处理、去全角/半角空格、去页眉页脚、复杂合并单元格表格） |
| **工程图表绘制** | **`matplotlib` / `graphviz` / `Pillow`（高 DPI 矢量/位图输出）** | 自动根据工期与工序数据生成施工进度**横道图（甘特图）**、**双代号网络图**及标准化**场布图**，支持一键转灰度适配暗标 |

---

## 三、 中间件全景设计与选型原则

**选型原则：极简运维、一专多能、平滑演进。** 鉴于 Nova-Bid-Agent 当前部署形态为单机 Docker Compose（仅 1 个 PG 容器），初期绝不盲目堆砌 Kafka + Elasticsearch + Milvus + Zookeeper 等重型组件，而是通过 **4 个核心基础设施组件**覆盖 95% 的生产诉求，并预留清晰的规模化拆分接口。

### 3.1 核心中间件清单与职责矩阵

| 中间件 | MVP / 成长阶段选型 | 大规模演进方向 | 核心承担职责 | 租户隔离设计要点 |
| --- | --- | --- | --- | --- |
| **主库 + 向量 + 全文** | **PostgreSQL 17**（升级为 `pgvector/pgvector:pg17`，启用 `pgvector` + `pg_trgm` / `pgroonga`） | 百万级租户或十亿级切片时，向量拆至 **Qdrant**（支持原生 Tenant Partition），分析报表拆至 **ClickHouse** | 1. 全部业务强事务与积分账本<br>2. 企业知识库向量与全文混合检索（单库 ACID 同步，无双写一致性风险） | 表级强制 `tenant_id NOT NULL`；向量检索层封装强制 `WHERE tenant_id = $1` 预过滤；建立 `(tenant_id, ...)` 联合索引与 HNSW 分区策略 |
| **内存引擎 / 队列 / 锁 / 总线** | **Redis 7**（或开源协议友好的 **Valkey 8**） | Redis Sentinel / Cluster；超高吞吐异步总线可拆出 **RabbitMQ / NATS JetStream** | 1. **持久化任务队列**（BullMQ/Celery，取代内存 `AsyncTaskQueue`）<br>2. **分布式锁**（防并发重复生成/导出）<br>3. **多级热缓存**（用户/权限/订阅快照）<br>4. **分布式限流**（API 与租户 AI 并发配额）<br>5. **SSE Pub/Sub** 跨实例事件广播 | 1. Key 强制规范 `nb:t:{tenantId}:{module}:{id}`<br>2. 队列采用 **按套餐分级队列（`q:enterprise` / `q:pro` / `q:free`）+ 租户 Fair Concurrency 信号量**，杜绝单个租户占满 Worker |
| **对象存储（OSS）** | **MinIO**（私有化/自建）或 **阿里云 OSS**（公有云），代码层统一走 S3 协议 | 多地域 CDN 加速 + 生命周期自动冷归档（Infrequent Access / Glacier） | 存放招标原件、工程清单、CAD 图纸、知识库文档/抽图、AI 生成配图、历史标书快照、导出的 Word/PDF | 1. 强制私有读写桶（禁止公开 URL）<br>2. 物理路径强制 `/{tenantId}/{category}/{bizId}/{uuid}.{ext}`<br>3. 所有上传/下载均由 NestJS 校验 `tenantId` 归属后签发短时 Presigned URL（如 15min 有效） |
| **AI 模型网关** | **LiteLLM Proxy**（或自研轻量 AI Gateway） | 结合 vLLM / SGLang 接入大客户私有化开源模型（Qwen / DeepSeek） | 1. 屏蔽多家大模型 API 差异（文本/推理/多模态/OCR/文生图）<br>2. 失败自动降级切备模型<br>3. 统一 Token 精确回传与成本核算<br>4. 支持大客户 **BYOK**（自带 API Key） | 请求透传 `x-tenant-id` 与 `x-plan-tier`；按租户配置 TPM/RPM 熔断阀值；按租户密钥池隔离加密存储 BYOK 凭据 |
| **文档渲染中间件** | **Gotenberg**（无状态 LibreOffice + Chromium 容器池） | K8s HPA 按 CPU 自动扩缩容 | 1. `.doc/.docx` 转 PDF 供前端 `PDF.js` 原文预览<br>2. 导出 Word 转 PDF 精确回算真实页数（暗标硬卡页数校验） | 无状态临时沙箱，请求结束立即销毁磁盘临时文件，零租户数据残留 |
| **可观测性栈** | **OpenTelemetry + Prometheus + Grafana + Loki + Langfuse** | 接入商业 APM / SOC 审计平台 | API/Worker 指标、日志聚合、AI Prompt 版本管理、Token 延迟与幻觉/失败率追踪 | 全链路注入 `traceId + tenantId + taskId`；Loki 与 Langfuse 支持按 `tenantId` 秒级定位单租户故障与真实算力成本 |

### 3.2 为什么初期用 `PostgreSQL + pgvector` 而不直接上 `Milvus / ES`？
- **数据强一致性与隔离安全**：企业删除知识库文档或租户注销时，同库事务或同库软删过滤即可 100% 保证“文档删了，向量立即不可见”，彻底消除跨库同步延迟导致的机密泄露。
- **部署与私有化成本**：招投标行业极度看重私有化交付（如客户内网单台/双台服务器交付）。`PG(pgvector) + Redis + MinIO + Gotenberg` 四件套可在单机 Docker Compose 下稳定运行，大幅降低交付门槛。

---

## 四、 从租户基础设施角度的深度差距分析

对照 **Nova-Bid-Agent 现有底座**（已落地 `TenantBaseEntity`、`TenantAccessGuard`、`QuotaGuard`、订阅状态机、双池积分账本、平台 `X-Tenant-Id` 代管）与 **生产级 B2B AI 编标 SaaS** 的真实运行要求，以下从 **8 个基础设施维度**逐项剖析当前存在的差距：

### 4.1 差距总览矩阵

| 维度 | 现有底座成熟度 | 核心基础设施差距 | 风险/优先级 |
| --- | :---: | --- | :---: |
| **1. 非结构化与向量数据隔离** | ⭐⭐☆☆☆ | 对象存储仅文档约定未落地、`max_storage_mb` 未计量拦截、缺多租户 RAG 强隔离检索层、缺数据库纵深防御（RLS 预案） | **P0（阻断）** |
| **2. 异步长任务与“吵闹邻居”隔离** | ⭐☆☆☆☆ | 仅进程内 `AsyncTaskQueue`（重启丢任务）、无租户并发任务配额、无分级优先级公平调度队列、无分布式限流 | **P0（阻断）** |
| **3. AI 动态计量与成本风控** | ⭐⭐⭐☆☆ | 积分模型仅固定预扣/全退，缺“冻结→分章核销→部分退还”；缺企业内部门/人预算限额与导出字数审批流；缺租户级真实 AI 成本毛利账单 | **P0 / P1** |
| **4. 租户内数据权限与企业 IAM** | ⭐⭐⭐☆☆ | 同租户内缺部门/个人/项目级 `DataScope`（会造成分公司间串标泄密）；逐请求查库缺 Redis 缓存与 Token 踢人；缺短信登录/SSO/组织同步 | **P0 / P1** |
| **5. 实时流式与多人协同编辑** | ⭐☆☆☆☆ | 无 SSE 网关与 Redis Pub/Sub 跨实例推送；无多人同标书分章编辑锁/乐观锁 | **P0 / P1** |
| **6. 租户级配置、白标与通知** | ⭐⭐☆☆☆ | 字典/参数仅平台只读，缺租户级配置覆盖（暗标默认模板/审批阈值/BYOK）；`feature_branding` 白标未实现；无统一站内信/邮件/短信/企微通知中心 | **P1** |
| **7. 安全合规与租户生命周期** | ⭐⭐☆☆☆ | 缺标书静态加密与下载水印审计；缺租户注销三端联动数据销毁（PG+OSS+向量）与停用时强杀运行中任务；缺租户级可观测告警 | **P1** |
| **8. 弹性部署与私有化交付** | ⭐⭐☆☆☆ | 当前单镜像合并 Nginx+NestJS 且无外部状态存储，无法水平扩缩容；未区分 API 节点与 Python AI/渲染计算节点；缺私有化离线部署模板 | **P1 / P2** |

---

### 4.2 八大维度逐项深度拆解

#### 差距 1：数据存储隔离停留在关系表层，文件与向量存在重大盲区（P0）
- **现状依据**：[ADR-101](../决策/ADR-101-多租户隔离模型.md) 与 [多租户与订阅套餐设计](../多租户/多租户与订阅套餐设计.md) 仅完成了 PostgreSQL 业务表的逻辑隔离；`max_storage_mb` 明确标记为“预留，本期不拦截”。
- **具体缺口**：
  1. **对象存储隔离基建缺失**：尚未建立 `TenantStorageService`，未实现租户文件元数据表（`tenant_file_asset`）、上传前容量配额拦截（`Quota('storage')`）、上传后已用容量原子累计、软删与物理 GC 回收容量。
  2. **RAG 向量隔离防线缺失**：AI 编标的核心竞争力在于调用企业过往优秀标书与产品库；若向量检索由 Python 侧直接拼接 SQL，极易漏掉 `tenant_id` 导致 **A 公司的施工工艺/底价/资质被写进 B 公司的标书**。必须建设统一的 `TenantVectorStore` 抽象，将 `tenantId` 设为不可绕过的强制构造参数，并配套跨租户 RAG 零泄露自动化集成测试。
  3. **缺少数据库级纵深防御（PG RLS 开关）**：目前依赖开发自觉写 `where: { tenantId }`，随着后续模块从 4 个增长到十几个（特别是看板复杂聚合原生 SQL），人为漏写风险剧增；建议在底座规划“高敏感表可选 PG RLS 校验层”或 TypeORM Scoped Repository 强制包装器（禁止业务 Service 直接注入未绑定 `tenantId` 的裸 Repository）。

#### 差距 2：缺少租户级算力隔离与“吵闹邻居”防护（P0）
- **现状依据**：当前后端仅有一个内存 `AsyncTaskQueue`（并发 4、队容 200），`QuotaGuard` 仅支持 `max_users` 和 `max_depts` 两个静态人数/部门数配额。
- **具体缺口**：
  1. **长任务无持久化与上下文透传契约**：服务重启或发布更新会导致所有正在解析/生成中的标书任务静默丢失且预扣积分无法回滚。必须建立带 `TenantJobContext` 的 BullMQ 持久化任务中心，包含心跳超时回收（Stalled Job Recovery）与自动退分。
  2. **无租户并发任务与 LLM 速率配额**：AI 编标属于高消耗长尾负载。必须在 `Plan.quotas_snapshot` 中扩展动态算力配额：
     - `max_concurrent_ai_tasks`（租户同时运行的 AI 任务数上限）
     - `max_pages_per_bid`（单份标书最大生成页数，如免费 50 页、专业 500 页、企业 5000 页）
     - `max_kb_docs` / `max_storage_mb`（知识库文档数与总存储空间）
     - `rpm_limit` / `tpm_limit`（租户级 API 与大模型速率限制）
  3. **无分档优先级调度（Tiered Fair Queuing）**：缺少按套餐等级隔离的 Worker 消费队列，无法保障付费企业租户在开标高峰期（如周一上午 9 点集中赶标）的 SLA。

#### 差距 3：积分账本需升级为“动态三段式结算 + 企业内部额度管控”（P0 / P1）
- **现状依据**：`CreditService` 已实现双余额池、原子防超扣和幂等退还，但目前验证模式（见 [标书项目管理设计.md](./标书项目管理设计.md)）是“单次固定扣 10 积分，失败全额退”。
- **具体缺口**：
  1. **动态变动成本的“预冻结 → 分章实扣 → 余量解冻”缺失**：一键生成 1000 页标书可能拆为 40 个子章节任务，运行到第 30 章若因模型限流中断，既不能全退（已消耗真实 Token），也不能全扣（未交付完整标书），必须升级账本支持 **`RESERVE（冻结）→ SETTLE（按实际生成字数/章数核销）→ RELEASE（剩余释放）`** 状态流转。
  2. **企业内部成本分摊与“导出审批”风控缺失**：对照圣骏平台，企业管理层极度关注“哪个部门/哪个人花了多少字数”以及“防员工随手生成大量废稿并导出”。目前缺少：
     - 企业内部部门/个人月度积分限额（子预算 Allocation）；
     - 可配置的**导出审批开关**（当本轮新增字数 > 阈值或全量开启时，须经租户管理员审批同意后方可下载 Word，且正文再次修改后原审批单自动置为 `已失效`）。
  3. **租户 FinOps 成本透视缺失**：缺少将底层 LLM 实际 Token 成本、OCR 调用费、文生图费用与租户积分收入按 `tenantId` 关联对账的平台侧财务大盘。

#### 差距 4：缺少租户内数据范围权限（Data Scope）与企业级 IAM（P0 / P1）
- **现状依据**：现有 `system` 模块实现了“跨租户隔离 + 功能权限（RBAC）”，但同一租户内部只要拥有 `bid:project:query` 权限，即可查看本企业全部标书。
- **具体缺口**：
  1. **租户内数据隔离（Data Scope + 项目协作者 ACL）缺失**：大型建工/集成商往往有多个分公司、项目部或投标小组，不同业务线之间的投标方案与报价严禁互看。必须在 `Role` 模型补充 `dataScope`（`ALL / DEPT_AND_CHILD / DEPT_ONLY / SELF`），并在标书项目引入 `bid_project_member` 协作成员表。
  2. **认证热路径性能与会话治理缺口**：`JwtAuthGuard` + `PermissionsGuard` 逐请求直查 PostgreSQL，高频编辑器自动保存 + SSE 心跳会放大 DB 压力；需引入 Redis 短期热缓存（配变更主动失效）以及 **Token 黑名单/强制下线**机制。
  3. **国内 B 端登录与组织同步缺失**：目前仅支持用户名密码与邮箱注册；对照标书行业真实用户习惯，缺少 **手机号短信验证码登录**、**团队邀请链接加入**，以及 `feature_sso` 对应的 **企微/钉钉/飞书/OIDC 单点登录与组织架构同步**。

#### 差距 5：缺少实时流式通信与多人协同冲突防护（P0 / P1）
- **现状依据**：纯同步 HTTP REST 架构，Nginx 默认配置未针对 SSE 优化，数据库无编辑乐观锁。
- **具体缺口**：
  1. **SSE 基础设施缺失**：需打通“Python Worker → Redis Pub/Sub → NestJS SSE Hub → Nginx（`proxy_buffering off` + 长连接保活）→ 前端 `fetch-event-source`”，支持断线重连基于 `Last-Event-ID` 断点补发进度。
  2. **同租户多人协作防覆盖缺失**：一份大型标书常由技术负责人、质量经理、进度专员同时编写不同章节。MVP 至少需在章节实体加入 **乐观锁版本号（`version`）+ 章节级 Redis 软编辑锁（显示“张三正在编辑本节”）**；进阶可引入 Tiptap + Yjs（Hocuspocus）实现实时协同。

#### 差距 6：租户级配置、品牌白标与消息通知基建空缺（P1）
- **现状依据**：`system_config` 与 `system_dict` 当前仅支持平台共享只读；`Plan.feature_branding` 仅存布尔字段无落地；无统一消息通知模块。
- **具体缺口**：
  1. **租户级配置覆盖表（`tenant_config`）缺失**：用于承载每个租户专属的默认暗标样式方案、导出审批策略开关、敏感词/企业禁用词表、以及大客户 **BYOK 模型接入配置（加密存储）**。
  2. **品牌白标（White-Label）能力未落地**：未支持按租户绑定专属 Logo、系统名称、登录页背景与独立子域名（`{tenant}.novabid.com`），而这正是面向标书代写机构和大型集团客户高客单价的核心卖点。
  3. **多通道通知中心缺失**：长任务完成、审批待办/驳回、积分余量告警（如低于 15%）、订阅到期前提醒，需要统一的 `NotificationService`（站内信 + 邮件 + 短信 + 企微/钉钉群机器人 Webhook），并支持租户级通知偏好配置。

#### 差距 7：租户数据安全合规与全生命周期治理不足（P1）
- **现状依据**：已有操作日志（双主体）与软删，但缺少针对高密级商业文档的合规闭环。
- **具体缺口**：
  1. **租户停用/到期联动中断缺失**：当前停用租户仅在 HTTP Guard 拦截新请求，若该租户后台仍有运行中的 5000 页标书生成 Worker，未做状态联动强杀。
  2. **租户退场（Offboarding）三端数据彻底销毁缺失**：软删无法满足大客户“解约后彻底擦除我司标书与知识库”的合规诉求；需提供合规清理工具，联动彻底清除 **PG 业务数据 + MinIO/OSS 对象文件 + pgvector 向量切片**，并出具销毁审计回执。
  3. **敏感文件安全基建缺失**：缺少导出文件下载审计流水、可选明/暗水印（预览防泄密）、对象存储服务端静态加密（SSE-KMS/AES-256）以及提示词日志敏感信息脱敏。

#### 差距 8：单容器部署形态制约水平扩展与大客户私有化（P1 / P2）
- **现状依据**：[deploy/nova-bid/compose.yaml](../../deploy/nova-bid/compose.yaml) 将 Nginx 与 NestJS 打包在同一镜像中运行，外部仅依赖一个 PostgreSQL 容器。
- **具体缺口**：
  1. **无状态扩缩容受限**：需拆分 `web(nginx)`、`api(nestjs)`、`ai-worker(python)`、`render-worker(gotenberg/libreoffice)` 四类独立容器，通过无状态化设计实现按负载独立扩容（例如高峰期仅横向扩容 `ai-worker` 与 `render-worker`）。
  2. **私有化/混合云部署模式缺失**：招投标行业头部客户高度看重“数据不出内网”。需规划 **SaaS 多租户版** 与 **单租户私有化版（Docker Compose / Helm 一键包，支持切换本地 MinIO + 本地 vLLM 开源模型）** 同源架构，通过环境配置切换而非分叉两套代码。

---

## 五、 推荐的分阶段演进路线图

| 阶段 | 目标定位 | 架构与中间件动作 | 必须补齐的租户基础设施 |
| --- | --- | --- | --- |
| **Phase 1：AI 编标核心闭环（MVP 上线）** | 跑通“上传解析 → 评分点校对 → 目录 → Tiptap 写正文 → 附表 → 暗标 Word 导出” | 1. PG 升级至 `pgvector/pg17`<br>2. 引入 **Redis 7** + **MinIO/OSS** + **Gotenberg**<br>3. 新建 `ai-engine/`（Python FastAPI + Worker）与 **LiteLLM** 网关<br>4. 拆分 Compose 为独立容器 | 1. `TenantStorageService` + `max_storage_mb` 计量拦截<br>2. `TenantVectorStore` 强租户隔离检索<br>3. `TenantJobContext` 持久化队列 + 租户并发任务配额<br>4. 积分升级为“冻结→核销→部分退还”三段式<br>5. SSE 实时推送链路 + 租户内 `DataScope`（部门/个人）+ 章节乐观锁 |
| **Phase 2：企业商业化与风控增强** | 支撑中大型建工/政企团队协同采购与留存 | 1. 接入 **Langfuse + OTel + Prometheus/Loki** 全链路可观测<br>2. 队列升级为按套餐分级的 Fair Queue（VIP 优先）<br>3. 上线知识库“文档抽图”与“AI 产品录入” | 1. **导出审批工作流**（本轮新增字数/累计字数/修改失效）<br>2. 部门/个人子预算与经营看板（KPI/效能）<br>3. `tenant_config` 租户级配置覆盖 + 统一通知中心（站内/邮件/短信/企微）<br>4. 手机短信登录 + 团队邀请 + Redis 权限热缓存与 Token 吊销<br>5. 平台侧租户 FinOps 成本毛利看板 |
| **Phase 3：规模化与大客户私有化** | 拿下集团大客户、OEM 渠道与合规审查增量场景 | 1. 上线 **合规风控审查**（标书检查/查重/多版本比对）<br>2. 按需引入 **Yjs** 多人实时协同<br>3. 向量超规模时平滑外置 **Qdrant** | 1. `feature_sso`（企微/钉钉/OIDC 组织同步）<br>2. `feature_branding` 白标与独立域名<br>3. 大客户 **BYOK**（自带模型密钥）+ 可选 **PG RLS** 纵深防御<br>4. 租户退场三端彻底销毁 + 私有化单租户 Helm/Compose 交付包 |

# ADR-102：纯 NestJS 单栈 AI 编标与公有云多租户中间件架构

- 状态：已接受
- 日期：2026-11-26
- 关联：[ADR-101 多租户隔离模型](ADR-101-多租户隔离模型.md)；[多租户AI基建一期设计](../多租户/多租户AI基建一期设计.md)；[技术架构](../架构设计.md)

## 背景

Nova-Bid-Agent 确定优先面向**公有云多租户 SaaS** 形态演进为完整的 AI 编标平台。前期评估曾提出「NestJS 业务核 + Python AI/文档计算面」双语言方案，但在研发效率、vibe coding 单仓一致性、团队维护成本及公有云托管能力充分可用的背景下，需要明确以下核心架构选型：

1. 是否将全部业务与 AI 编排代码统一为 **TypeScript / NestJS** 单语言技术栈；
2. 向量检索、异步队列、对象存储、文档转换等中间件的最小可控集合；
3. 在公有云多租户优先策略下，如何兼顾重计算文档解析、暗标 Word 排版与租户资源隔离。

## 决策

### 1. 统一业务与 AI 编排语言为 TypeScript / NestJS（双进程同仓隔离）

- **100% TypeScript / NestJS 代码库**：不引入自定义 Python 业务服务，AI Agent 编排、RAG 切片检索、积分结算、暗标 Word 生成与工程图表渲染均在现有 `server/` Monorepo 内以 NestJS 模块实现，共享全部 TypeORM 实体、DTO、`TenantBaseEntity`、`CreditService` 与 ESLint/测试工程门禁。
- **同代码、双进程运行隔离**：虽然语言统一，但运行时按职责拆分为两类独立容器进程：
  - **API 进程（`src/main.ts`）**：承载 HTTP REST API、Guard 鉴权链、SSE 流式推送网关与轻量 CRUD，保证低延迟与高可用；
  - **Worker 进程（`src/worker.ts`，`NestFactory.createApplicationContext`）**：专门消费持久化队列，承载长耗时 AI 分章生成、RAG 索引、文档解析编排与 Word/图表渲染，避免内存峰值或长任务影响在线 API 响应。

### 2. 纯 NestJS 下的重计算能力边界与无状态外部依赖策略

针对 Node.js 生态相对薄弱的两个垂直环节，采用「NestJS 统一适配层 + 公有云 API / 无状态现成镜像」解决，保持团队**零 Python 代码维护成本**：

| 能力环节 | 纯 NestJS 实现方式 | 依赖与许可兼容性（MIT 兼容） |
| --- | --- | --- |
| **LLM 编排与结构化输出** | **Vercel AI SDK（`ai`）** / OpenAI SDK + Zod Schema，直连公有云模型 API 或 LiteLLM/百炼网关 | Apache-2.0 / MIT |
| **RAG Embedding 与 Rerank** | 公有云托管 Embedding / Rerank API（如阿里云百炼、SiliconFlow、OpenAI 兼容接口）+ TS 语义切片器 | 标准 HTTP API |
| **常规文档解析（Word/Excel/数字PDF）** | NestJS Worker 内直接使用 `exceljs`、`jszip`/`mammoth`、`unpdf` | MIT |
| **复杂扫描件 PDF / 表格 OCR / 图纸 / 抽图** | 定义 `DocumentParserAdapter` 接口，公有云优先接入**云端文档解析 API**（如阿里云文档智能 / TextIn / MinerU Cloud）或多模态视觉模型；如需自托管则直接对接官方现成 **Docling Serve** 无状态容器（纯 HTTP 调用） | 云服务 API / MIT 容器 |
| **暗标 Word（`.docx`）排版生成** | **`docx`（dolanmiu/docx，纯 TS 强类型）** + **`sharp`**（图片缩放/暗标一键灰度化）生成完整 OOXML 样式、1~6 级标题、自动编号、目录域、表格与图文混排 | MIT / Apache-2.0 |
| **工程图表（横道图 / 网络图 / 场布图）** | NestJS 端基于 **ECharts SSR / SVG 模板 + `sharp`**（或 Gotenberg Chromium 截图）生成高 DPI PNG，支持一键灰度适配暗标 | Apache-2.0 / MIT |
| **Word 转 PDF 预览与精确算页** | 对接无状态 **Gotenberg**（官方现成容器，封装 LibreOffice + Chromium），实现 `.doc/.docx` 转 PDF 供前端 `PDF.js` 原文对照，并回算暗标真实页数与刷新目录页码 | MIT |

### 3. 公有云多租户核心中间件最小集合（4 件套）

1. **PostgreSQL 17 + `pgvector` + `pg_trgm`**：升级现有 PG 镜像为 `pgvector/pgvector:pg17`，单库承载业务主数据、事务账本与多租户 RAG 向量混合检索，保证文档删除与向量隔离的强一致性。
2. **Redis 7 / Valkey 8**（公有云托管 Redis 优先，本地开发 Valkey 8 BSD-3）：统一承载 BullMQ 持久化任务队列、租户并发信号量与分布式限流、认证/权限热缓存、SSE 跨实例 Pub/Sub。
3. **对象存储（S3 协议统一抽象）**：公有云优先对接**阿里云 OSS（S3 兼容模式）/ AWS S3 / 腾讯云 COS**，本地开发使用 **MinIO**；强制私有桶 + `/{tenantId}/...` 路径前缀 + 短时 Presigned URL 前端直传。
4. **Gotenberg**：无状态文档转换容器池，零租户持久化数据，按需水平扩容。

### 4. 实施优先级：先基建、后业务

在开发完整 AI 编标业务模块前，优先落地 **Phase 1 多租户 AI 基础设施**（对象存储与容量配额、持久化任务队列与租户并发隔离、三段式动态积分结算、多租户向量检索隔离、租户内 `DataScope`、SSE 实时推送与 Redis 热缓存）。

## 理由

- **最大化 vibe coding 工程效率**：单仓单语言（TS + NestJS + Vue 3）避免维护 Node/Python 两套类型系统、两套 ORM 迁移与跨语言协议同步，AI 编码与 `pnpm check` 闭环效率最高。
- **契合公有云 SaaS 定位**：公有云下 OCR、复杂 PDF 解析、Embedding、Rerank 与多模态视觉均有成熟低价的托管 API，无需自建 GPU 与 Python 推理运维团队。
- **保留未来演进弹性**：所有重型外部能力（对象存储、文档解析、Embedding/Rerank、LLM 路由）均通过 NestJS DI Token 接口抽象，未来若承接私有化大客户，仅需替换 Adapter 指向本地 MinIO / Docling Serve / vLLM，无需重构业务代码。

## 影响

- `server/` 新增 `src/worker.ts` 独立启动入口，生产编排拆分 `api` 与 `worker` 容器。
- 废弃内存 `AsyncTaskQueue` 承载 AI 长任务的可能（内存队列仅保留给极轻量的审计日志写入，或统一迁移至 BullMQ）。
- 后续所有文件上传、向量切片、异步任务与流式推送必须通过 Phase 1 基础设施模块统一封装调用，禁止业务模块直连 S3/Redis/裸向量 SQL。

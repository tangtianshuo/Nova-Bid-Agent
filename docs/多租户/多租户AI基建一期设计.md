# 多租户 AI 基础设施（一期）设计

> 本文按 [rules/base.md](../../rules/base.md) 第 4 节「文档先行」编写，作为 [ADR-102 纯 NestJS 单栈 AI 编标与中间件架构](../决策/ADR-102-纯NestJS单栈AI编标与中间件架构.md) 落地前的**一期租户基础设施实施蓝图**。
> 本期聚焦**公有云多租户 SaaS** 场景，先补齐 6 项 P0/P1 租户级基础设施，为后续 AI 编标（文档解析、知识库 RAG、目录/正文流式生成、工程附表、暗标导出与审批）提供稳固底座。

---

## 1. 建设目标与范围

在现有 `system`（九域 RBAC）+ `tenant`（逻辑隔离 / 订阅套餐 / 双池积分）基础上，本期完成 **6 大基础设施模块**，全部采用 **NestJS 11 + TypeScript** 实现：

1. **双进程运行与公有云中间件基建**：PG17 启用 `pgvector`、接入 Redis（BullMQ / 缓存 / 限流 / PubSub）、接入 S3 协议对象存储与 Gotenberg；拆出 `api` + `worker` 双启动入口。
2. **多租户对象存储与容量配额（`TenantStorage`）**：私有桶 + `/{tenantId}/` 路径前缀 + 预签名直传 + 激活 `Plan.max_storage_mb` 实时计量与超额拦截。
3. **持久化异步任务中心、租户并发隔离与 SSE 推送（`TenantTask`）**：基于 BullMQ + `TenantJobContext` 契约 + 套餐分级优先级队列 + 租户并发信号量 + Redis Pub/Sub 驱动的 SSE 实时流式推送。
4. **三段式动态积分结算账本（`CreditService` 升级）**：在现有双余额池基础上增加 `reserve（预冻结）→ settle（按实核销 + 余量原路退回）→ cancel（失败/超时全额解冻）`，兼容现有 `consume/refund`。
5. **多租户 RAG 向量存储强隔离层（`TenantVector`）**：基于 `pgvector` + PostgreSQL 全文检索，底层强制绑定 `tenant_id` 预过滤，内置跨租户零泄露集成测试护栏。
6. **租户内数据权限（`DataScope`）+ 租户配置（`TenantConfig`）+ Redis 认证热缓存**：解决同企业不同部门/项目组标书互看泄密问题、缓解逐请求查库热点、预留租户级参数覆写能力。

---

## 2. 总体运行时拓扑

```mermaid
flowchart TB
    Browser["浏览器 (Vue 3 + Tiptap + PDF.js + fetch-event-source)"]
    Nginx["Nginx 网关\n(API 代理 / SSE 禁缓冲 / 静态资源)"]

    subgraph NestAPI["NestJS API 进程 (src/main.ts)"]
        Guards["全局 Guard 链\nSignature → JWT(Redis热缓存) → TenantAccess → Permissions → Quota"]
        API_Biz["业务接口 & SSE Hub\nStorage Presign · Task Submit/Stream · Credit · DataScope · TenantConfig"]
    end

    subgraph NestWorker["NestJS Worker 进程 (src/worker.ts)"]
        Q_Consumer["BullMQ 分级消费者\n(enterprise > pro > basic > free)"]
        AI_Exec["AI / RAG / Docx / Chart 执行器\n(Vercel AI SDK · docx · sharp)"]
        Cron_Job["定时兜底任务\n(僵尸冻结积分回滚 · 月度积分滚动 · 孤儿上传清理)"]
    end

    subgraph Infra["公有云核心中间件 (4 件套)"]
        PG["PostgreSQL 17 + pgvector + pg_trgm"]
        Redis["Redis 7 / Valkey 8\n(BullMQ · Pub/Sub · 热缓存 · 限流 · 并发锁)"]
        OSS["公有云 OSS / MinIO (S3 协议)\n(私有桶 · /{tenantId}/...)"]
        Gotenberg["Gotenberg 容器池\n(Word ↔ PDF 预览与算页)"]
        CloudAI["公有云模型与解析 API\n(LLM · Embedding · Rerank · OCR/DocParser)"]
    end

    Browser --> Nginx --> NestAPI
    Browser -.->|"Presigned URL 直传/下载"| OSS
    NestAPI --> PG
    NestAPI --> Redis
    NestAPI --> OSS
    NestAPI <-->|"BullMQ 投递 / Redis Pub/Sub 流式转发"| Redis
    Redis <--> NestWorker
    NestWorker --> PG
    NestWorker --> OSS
    NestWorker --> Gotenberg
    NestWorker --> CloudAI
```

---

## 3. 段位与模块规划

按 [新模块接入指南](../指南/新模块接入指南.md) 规范，规划基础设施落位：

| 能力域 | 代码落位 | 表前缀 | 错误码段 | 备注 |
| --- | --- | --- | --- | --- |
| Redis / 缓存 / 限流 | `server/src/common/redis/` | 无 | 通用 `000` | 全局基础设施模块 |
| 数据权限 `DataScope` | `server/src/common/data-scope/` + `system_roles` 扩展 | 扩展 `system_roles` | `001` | 与 `system` 部门/角色联动 |
| 三段式积分冻结 | `server/src/modules/tenant/credit/` 扩展 | `tenant_credit_*` | 沿用 `003` | 归属 `tenant` 模块 |
| 租户配置覆盖 | `server/src/modules/tenant/config/` | `tenant_config` | 沿用 `003` | 归属 `tenant` 模块 |
| 对象存储与容量配额 | `server/src/modules/storage/`（或 `infra/storage`） | `tenant_file_asset` | `005`（新登记） | 通用租户文件资产底座 |
| 异步任务与 SSE 中心 | `server/src/modules/task/`（或 `infra/task`） | `tenant_async_task` | `006`（新登记） | 承载所有长耗时 AI/导出任务 |
| 多租户向量检索引擎 | `server/src/modules/vector/`（或 `infra/vector`） | `kb_chunk_embedding` | `007`（新登记） | 强租户隔离 RAG 底座 |

> 注：也可将 `storage`、`task`、`vector` 收敛到统一的 `infra` 模块（占用错误码段 `005`，按子域 `001 存储 / 002 任务 / 003 向量` 划分），减少模块段消耗，推荐采用 **`infra`（模块段 `005`）** 聚合方式。

---

## 4. 六大核心基建详细设计

### 4.1 基建一：双进程入口与中间件装配

1. **Docker / 本地开发编排升级**：
   - PostgreSQL 镜像从 `postgres:17-bookworm` 切换为 `pgvector/pgvector:pg17`，通过初始化迁移执行 `CREATE EXTENSION IF NOT EXISTS vector; CREATE EXTENSION IF NOT EXISTS pg_trgm;`。
   - 新增 `redis`（本地 `valkey/valkey:8-alpine` 或 `redis:7-alpine`，公有云直连托管 Redis）、`gotenberg`（`gotenberg/gotenberg:8`）、开发态 `minio`（公有云直连阿里云 OSS S3 端点）。
2. **NestJS 双启动入口**：
   - `server/src/main.ts`：HTTP + SSE API 服务（仅启用 BullMQ Producer，不挂载重任务 Processor）。
   - `server/src/worker.ts`：独立 Worker 进程（`NestFactory.createApplicationContext(WorkerModule)`，挂载 BullMQ Processors 与定时兜底 Cron，优雅停机时等待运行中任务完成或安全释放锁）。
   - `server/package.json` 新增 `dev:worker`、`start:worker` 脚本；Nginx 配置增加 `/api/infra/tasks/*/stream`（或统一 `/api/**/stream`）的 `proxy_buffering off; proxy_cache off; proxy_read_timeout 3600s;`。

---

### 4.2 基建二：多租户对象存储与容量配额（`infra/storage`）

#### 数据模型

```mermaid
erDiagram
    TENANT ||--o{ TENANT_FILE_ASSET : "拥有文件资产"
    TENANT ||--|| TENANT_STORAGE_USAGE : "实时空间统计"

    TENANT_FILE_ASSET {
        uuid id PK
        uuid tenant_id "继承 TenantBaseEntity，非空索引"
        varchar object_key UK "强制 /{tenantId}/{category}/{yyyyMM}/{uuid}.{ext}"
        varchar category "tender / boq / drawing / kb_doc / kb_img / export / temp"
        varchar original_name
        varchar mime_type
        bigint size_bytes
        varchar sha256 "同租户秒传/去重依据"
        varchar status "uploading / ready / deleted"
        varchar biz_type "关联业务类型"
        uuid biz_id "关联业务ID"
        timestamptz expires_at "临时文件过期时间"
    }

    TENANT_STORAGE_USAGE {
        uuid tenant_id PK
        bigint used_bytes "已用字节数（含 ready 状态文件）"
        bigint reserved_bytes "上传中预占字节数"
        int file_count
        timestamptz update_time
    }
```

#### 核心链路与隔离铁律
1. **预签名直传（不经过 NestJS 内存）**：
   - `POST /api/infra/storage/presign-upload`：校验 MIME 白名单与单文件大小上限 → 事务内加 `pg_advisory_xact_lock(tenantId)` 校验 `used_bytes + reserved_bytes + fileSize <= max_storage_mb * 1024 * 1024` → 预占 `reserved_bytes` 并创建 `uploading` 记录 → 签发 15 分钟 S3 PUT Presigned URL。
   - `POST /api/infra/storage/:id/confirm`：前端直传完毕回调 → 后端 `HeadObject` 校验对象真实存在与真实字节数 → 更新为 `ready`，`reserved_bytes` 转为 `used_bytes`。
2. **安全下载**：
   - `GET /api/infra/storage/:id/presign-download`：强制校验 `asset.tenantId === requestContext.tenantId`（跨租户返回 `文件不存在`）→ 签发短时只读 GET Presigned URL（禁止暴露永久公开链接）。
3. **容量回收**：软删文件后扣减 `used_bytes`，由 Worker 定时任务延迟（如 7 天后或租户销毁时）物理删除 S3 对象；超时未 `confirm` 的 `uploading` 记录由定时任务自动释放 `reserved_bytes`。

---

### 4.3 基建三：持久化异步任务中心、并发隔离与 SSE（`infra/task`）

#### 数据模型与上下文契约

```mermaid
erDiagram
    TENANT ||--o{ TENANT_ASYNC_TASK : "拥有异步任务"
    TENANT_ASYNC_TASK {
        uuid id PK
        uuid tenant_id "继承 TenantBaseEntity"
        uuid operator_id "发起人"
        varchar task_type "tender_parse / kb_index / bid_outline / bid_generate / bid_export"
        varchar biz_type
        uuid biz_id
        varchar status "pending / running / completed / failed / cancelled"
        smallint progress "0~100"
        varchar stage_message "当前阶段文案"
        jsonb payload_summary "任务输入摘要（脱敏）"
        jsonb result_summary "输出产物摘要（如 fileAssetId）"
        varchar error_code
        text error_message
        uuid credit_reservation_id "关联积分冻结单"
        timestamptz started_at
        timestamptz finished_at
    }
```

- **强类型 `TenantJobContext`**：所有入队 Job 必须包含 `{ taskId, tenantId, operatorId, planTier, creditReservationId, traceId }`。Worker 消费时自动重新开启 `requestContext` 异步域并注入 `tenantId` / `operatorId`，彻底杜绝脱离 HTTP 请求后上下文丢失。
- **防“吵闹邻居”两道防线**：
  1. **租户并发任务上限**：`Plan.quotas_snapshot` 扩展 `maxConcurrentAiTasks`（免费 1 / 基础 2 / 专业 5 / 企业 10）与 `maxPagesPerBid`；入队前经 Redis 计数器 + 事务校验运行中任务数，超限直接拦截返回 `QUOTA_CONCURRENT_TASK_EXCEEDED`。
  2. **套餐分级优先级队列**：BullMQ `priority` 按套餐赋权（`enterprise: 1`、`pro: 5`、`basic: 10`、`free: 20`），确保高峰期付费企业租户优先获得 Worker 算力。
- **SSE 实时推送链路**：
  - Worker 在每个阶段节点或 LLM 流式 Chunk 写入 Redis Pub/Sub（频道 `nb:sse:t:{tenantId}:task:{taskId}`），同时节流更新数据库 `progress`；
  - API 节点暴露 `GET /api/infra/tasks/:taskId/stream`（`@Sse()`），校验租户归属后订阅对应频道并向前端推送标准事件（`progress` / `chunk` / `completed` / `failed` / `heartbeat`）；前端使用 `@microsoft/fetch-event-source` 携带 `Authorization` 与 `X-Tenant-Id` 连接。

---

### 4.4 基建四：三段式动态积分结算升级（`tenant/credit` 扩展）

在完全保留现有 `CreditService.consume()` 与 `refund()` 向后兼容的基础上，新增冻结表 `tenant_credit_reservation` 与双池冻结列（`frozen_period_balance`、`frozen_bonus_balance`）：

```mermaid
stateDiagram-v2
    [*] --> RESERVED: reserve() 预冻结\n(优先冻周期池, 不足冻永久池)
    RESERVED --> PARTIAL_SETTLED: settleChunk() 分章阶段核销\n(可选: 长标书逐章落账)
    PARTIAL_SETTLED --> PARTIAL_SETTLED: 下一章核销
    RESERVED --> SETTLED: settle() 最终核销实扣\n+ 余量原路解冻
    PARTIAL_SETTLED --> SETTLED: 最终结算\n+ 余量原路解冻
    RESERVED --> CANCELLED: cancel() / 超时兜底\n全额原路解冻
    PARTIAL_SETTLED --> CANCELLED: 中途终止\n未核销部分原路解冻
    SETTLED --> [*]
    CANCELLED --> [*]
```

- **核心约束**：
  1. `reserve` 事务内原子扣减可用余额并转入 `frozen_*` 池，校验 `(period_balance + bonus_balance) >= estimatedAmount`；
  2. `settle` 按实际消耗（如真实生成字数/Token 折算积分）从冻结池实扣并写入 `consume` 流水，**若 `actual < reserved`，差额严格按原冻结来源比例退回 `period_balance` / `bonus_balance`**（若冻结期间恰逢跨月周期滚动导致原周期已清零，仅退回 `bonus_balance` 份额，已过期周期池不再复活）；
  3. 定时兜底扫描超时（如超过 2 小时仍处于 `RESERVED` 且对应异步任务已终态/丢失）的僵尸冻结单，自动触发 `cancel` 防止积分锁死。

---

### 4.5 基建五：多租户 RAG 向量存储强隔离层（`infra/vector`）

#### 数据模型

```mermaid
erDiagram
    TENANT ||--o{ KB_CHUNK_EMBEDDING : "租户隔离拥有"
    KB_CHUNK_EMBEDDING {
        uuid id PK
        uuid tenant_id "继承 TenantBaseEntity，非空强索引"
        uuid document_id "来源知识库文档ID"
        varchar kb_type "tech_doc / product / tender_case"
        int chunk_index
        varchar heading_path "如 第三章/3.2施工工艺"
        text content "切片正文"
        int token_count
        jsonb metadata "标签/页码/产品型号等结构化过滤属性"
        vector embedding "vector(1024)，适配主流中文向量模型"
        tsvector search_vector "全文检索列"
    }
```

#### 安全与性能设计
1. **不可绕过的租户过滤封装**：对外仅导出 `TenantVectorService`（禁止业务层直接注入 `KbChunkEmbedding` Repository），所有 `upsert` / `deleteByDocument` / `hybridSearch` 方法签名首个必传参数均为 `tenantId`（或自动取自 `requestContext.tenantId`），SQL 固定携带 `WHERE tenant_id = $1 AND deleted_at IS NULL`。
2. **混合检索 + RRF 融合**：单库同时执行 `embedding <=> $queryVec`（余弦距离 HNSW 检索 Top-K）与全文/三元组检索（`pg_trgm` / `tsvector`），在 NestJS 内存执行 RRF（Reciprocal Rank Fusion）合并后再调用托管 Rerank API 精排，输出带出处溯源（`documentId` + `headingPath`）的上下文片段。
3. **跨租户零泄露自动化 e2e**：作为完成定义（DoD）必检用例，验证租户 A 入库的同义文档绝对不会出现在租户 B 的 Top-K 检索结果中。

---

### 4.6 基建六：租户内数据权限（`DataScope`）+ 配置覆盖 + 认证热缓存

1. **租户内数据范围权限（`DataScope`）**：
   - `system_roles` 新增 `data_scope smallint NOT NULL DEFAULT 1`：
     - `1`：本租户全部数据（`tenant_admin` 默认）
     - `2`：本部门及以下数据
     - `3`：仅本部门数据
     - `4`：仅本人创建及被授权协作的数据
   - 多角色取**并集最大权限**；提供通用 `DataScopeService.applyScope(qb, alias, userContext, options)`，统一拼接 `(alias.dept_id IN (...) OR alias.creator = :userId OR EXISTS (SELECT 1 FROM ... 协作者表))`。
   - 为 `bid_project` 同步补充 `dept_id` 字段（创建时自动取创建人主部门），实现不同分公司/事业部标书互不可见。
2. **租户级配置覆盖（`tenant_config`）**：
   - 表结构：`tenant_id`、`config_key`、`config_value jsonb`、`is_secret boolean`（敏感项如未来扩展 Webhook Secret / API Key 使用 AES-256-GCM 加密落库），唯一索引 `(tenant_id, config_key) WHERE deleted_at IS NULL`。
   - 预置标准配置键：默认暗标排版方案 ID、导出审批开关与字数阈值、企业写作禁用词、企微/钉钉通知 Webhook。
3. **Redis 认证热缓存与分布式限流**：
   - 在 `JwtAuthGuard` 与 `PermissionsGuard` 引入短期 Redis 缓存（Key：`nb:auth:u:{userId}`、`nb:auth:t:{tenantId}`、`nb:auth:p:{userId}`，TTL 300s）；
   - 当用户被停用、角色权限变更、租户被停用或订阅变更时，由对应 Service 主动发布精准缓存失效（`del`），兼顾实时安全与高频 SSE/编辑器保存场景下的数据库减压；
   - 引入 `@nestjs/throttler`（Redis Storage），实现按 `tenantId` 维度的全局 API 限流（替代无状态裸奔）。

---

## 5. 分步实施里程碑（建议拆为 4 个独立迭代 PR）

| 迭代阶段 | 交付内容 | 验收标准（DoD） |
| --- | --- | --- |
| **M1：中间件与双进程底座** | PG17 切换 `pgvector` 镜像 + 初始化迁移；封装全局 `RedisModule`；新增 `src/worker.ts` 独立入口；接入 Redis 认证热缓存 + `@nestjs/throttler` 分布式限流；更新 `compose.yaml` 与 Nginx SSE 规则 | `pnpm check` 全绿；本地可同时拉起 `api` + `worker` + `pgvector` + `redis` + `minio` + `gotenberg` |
| **M2：对象存储与容量配额** | 落地 `infra/storage`（S3/OSS 适配、`tenant_file_asset`、`tenant_storage_usage`、预签名直传/确认/下载、激活 `max_storage_mb` 拦截与软删容量回收） | 跨租户下载拦截 e2e 通过；超 `max_storage_mb` 上传被拦截；容量原子统计并发单测通过 |
| **M3：任务队列、SSE 与三段式积分** | 落地 `infra/task`（BullMQ 分级队列、`TenantJobContext`、租户并发任务上限拦截、`@Sse()` + Redis Pub/Sub 推送）；升级 `CreditService` 三段式冻结/核销/原路解冻与僵尸单兜底 | 模拟 AI 长任务端到端流式进度推送通过；模拟中途失败部分核销+余量原路退回单测全绿；租户并发超限拦截通过 |
| **M4：多租户 RAG 向量层 + DataScope + 租户配置** | 落地 `infra/vector`（`kb_chunk_embedding`、`TenantVectorService` 混合检索 + Provider 抽象）；`system_roles` 增加 `data_scope` 并改造 `bid_project` 验证部门隔离；落地 `tenant_config` CRUD | 跨租户 RAG 零泄露 e2e 通过；同租户 A/B 部门标书互不可见 e2e 通过；`pnpm check && pnpm build` 全绿 |

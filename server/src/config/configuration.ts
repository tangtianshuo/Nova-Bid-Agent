/*
 * 作者: Harley-xk
 * 创建: 2026-09-10
 *
 * 描述: 环境配置工厂：统一从环境变量读取配置项，未设置时使用默认值，供 ConfigModule 加载
 */

import type { DataSourceOptions } from 'typeorm'

/** JWT 开发默认密钥：本地零配置可跑；生产沿用该值时 SystemModule 启动 fail-fast（见 system.module.ts） */
export const DEFAULT_JWT_SECRET = 'dev-jwt-secret-change-me'

export default () => {
  const env = process.env.NODE_ENV ?? 'development'
  const isTest = env === 'test'
  const redisEnabled = process.env.REDIS_ENABLED === 'true'
  // 认证热缓存在测试环境默认关闭，避免单测/e2e 直接改 stub DB 后命中旧缓存；开启 Redis 时默认联动启用
  const authCacheEnabled = process.env.AUTH_CACHE_ENABLED !== undefined
    ? process.env.AUTH_CACHE_ENABLED === 'true'
    : (!isTest && redisEnabled)
  // 分布式 API 限流在测试环境默认关闭，避免高频 e2e 误触发 429；非测试环境默认开启
  const throttleEnabled = process.env.THROTTLE_ENABLED !== undefined
    ? process.env.THROTTLE_ENABLED === 'true'
    : !isTest

  return {
    // 运行环境：development / test / production（DB_SYNC 收紧等安全开关按此判断）
    env,
    port: parseInt(process.env.PORT ?? '3000', 10),
    swaggerEnabled: process.env.SWAGGER_ENABLED !== 'false',
    appRole: (process.env.APP_ROLE ?? 'all') as 'api' | 'worker' | 'all',
    jwt: {
      // 签名密钥：默认开发值仅供本地；生产必须配置独立 JWT_SECRET（SystemModule 启动校验）
      secret: process.env.JWT_SECRET ?? DEFAULT_JWT_SECRET,
      // token 有效期（ADR-003 实施定稿：8 小时；无刷新 token，过期重新登录）
      expiresIn: process.env.JWT_EXPIRES ?? '8h',
    },
    user: {
      // 新建用户初始口令：不传口令创建时使用（批次五迁入参数表驱动）
      initPassword: process.env.USER_INIT_PASSWORD ?? 'admin123',
    },
    signature: {
      // 写方法签名校验开关：默认关闭（存量环境零影响），.env.example 模板值为 true 引导新项目启用
      enabled: process.env.SIGNATURE_ENABLED === 'true',
      // HMAC 密钥：enabled 且为空时 SignatureModule 启动 fail-fast（安全机制不得静默失效）
      secret: process.env.SIGNATURE_SECRET ?? '',
      // 签名有效时间窗（毫秒），默认 5 分钟；同时决定 nonce 防重放窗口（2 倍时间窗）
      expireMs: parseInt(process.env.SIGNATURE_EXPIRE_MS ?? String(5 * 60 * 1000), 10),
    },
    database: {
      // 数据库类型：默认 postgres（首选），经 DB_TYPE 按项目需要切换（仅承诺主流数据库，不做国产适配）
      type: (process.env.DB_TYPE ?? 'postgres') as DataSourceOptions['type'],
      host: process.env.DB_HOST ?? 'localhost',
      port: parseInt(process.env.DB_PORT ?? '5432', 10),
      username: process.env.DB_USERNAME ?? 'postgres',
      password: process.env.DB_PASSWORD ?? 'postgres',
      database: process.env.DB_DATABASE ?? 'n_1',
      synchronize: process.env.DB_SYNC === 'true',
    },
    redis: {
      // 未显式启用时回退到进程内兼容模式，保证无 Redis 本地开发与 e2e 测试零外部依赖可跑
      enabled: redisEnabled,
      host: process.env.REDIS_HOST ?? 'localhost',
      port: parseInt(process.env.REDIS_PORT ?? '6379', 10),
      password: process.env.REDIS_PASSWORD ?? '',
      db: parseInt(process.env.REDIS_DB ?? '0', 10),
      keyPrefix: process.env.REDIS_KEY_PREFIX ?? 'nb:',
    },
    authCache: {
      enabled: authCacheEnabled,
      ttlSec: parseInt(process.env.AUTH_CACHE_TTL_SEC ?? '300', 10),
    },
    throttle: {
      enabled: throttleEnabled,
      ttlMs: parseInt(process.env.THROTTLE_TTL_MS ?? '60000', 10),
      limit: parseInt(process.env.THROTTLE_LIMIT ?? '300', 10),
    },
    worker: {
      concurrency: parseInt(process.env.WORKER_CONCURRENCY ?? '4', 10),
    },
    // 通用 S3 协议对象存储配置（兼容 AWS S3 / 阿里云 OSS S3 端点 / 腾讯云 COS / 本地 MinIO）
    s3: {
      endpoint: process.env.S3_ENDPOINT ?? 'http://localhost:9000',
      publicEndpoint: process.env.S3_PUBLIC_ENDPOINT ?? process.env.S3_ENDPOINT ?? 'http://localhost:9000',
      region: process.env.S3_REGION ?? 'us-east-1',
      bucket: process.env.S3_BUCKET ?? 'nova-bid',
      accessKeyId: process.env.S3_ACCESS_KEY_ID ?? '',
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? '',
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
      presignExpiresSec: parseInt(process.env.S3_PRESIGN_EXPIRES_SEC ?? '900', 10),
      autoCreateBucket: process.env.S3_AUTO_CREATE_BUCKET === 'true',
    },
    // 通用 OpenAI 兼容模型与文档解析配置
    ai: {
      apiKey: process.env.OPENAI_API_KEY ?? '',
      baseUrl: process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1',
      defaultModel: process.env.AI_DEFAULT_MODEL ?? 'gpt-4o-mini',
      reasoningModel: process.env.AI_REASONING_MODEL ?? 'o3-mini',
      mockEnabled: process.env.AI_MOCK_ENABLED !== undefined
        ? process.env.AI_MOCK_ENABLED === 'true'
        : isTest,
      embeddingModel: process.env.AI_EMBEDDING_MODEL ?? 'text-embedding-3-small',
      embeddingDimensions: parseInt(process.env.AI_EMBEDDING_DIMENSIONS ?? '1024', 10),
      rerankBaseUrl: process.env.AI_RERANK_BASE_URL ?? '',
      rerankApiKey: process.env.AI_RERANK_API_KEY ?? '',
      rerankModel: process.env.AI_RERANK_MODEL ?? '',
      docParserBaseUrl: process.env.AI_DOC_PARSER_BASE_URL ?? '',
      docParserApiKey: process.env.AI_DOC_PARSER_API_KEY ?? '',
    },
    // 无状态文档转换服务（Word ↔ PDF 预览与精确算页）
    gotenberg: {
      url: process.env.GOTENBERG_URL ?? 'http://localhost:3001',
    },
  }
}

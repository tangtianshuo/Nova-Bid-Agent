#!/bin/sh
# Nova-Bid-Agent 容器入口：支持 APP_ROLE=api | worker | all（ADR-102 双进程同镜像启动）
set -e

APP_ROLE=${APP_ROLE:-all}
WAIT_TIMEOUT=${DB_WAIT_TIMEOUT:-120}
elapsed=0

until node -e "const { Client } = require('pg')
const c = new Client({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 5432),
  user: process.env.DB_USERNAME,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_DATABASE,
})
c.connect().then(() => c.end()).then(() => process.exit(0)).catch(() => process.exit(1))"; do
  if [ "$elapsed" -ge "$WAIT_TIMEOUT" ]; then
    echo "数据库等待超时（${WAIT_TIMEOUT}s），容器退出" >&2
    exit 1
  fi
  echo "等待数据库就绪（已等 ${elapsed}s）..."
  sleep 2
  elapsed=$((elapsed + 2))
done

if [ "$APP_ROLE" = "worker" ]; then
  echo "以独立 Worker 模式启动（APP_ROLE=worker）..."
  exec node dist/worker.js
fi

echo "确保基础与向量扩展已启用（uuid-ossp / pg_trgm / vector）..."
node -e "const { Client } = require('pg')
const c = new Client({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 5432),
  user: process.env.DB_USERNAME,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_DATABASE,
})
c.connect()
  .then(() => c.query('CREATE EXTENSION IF NOT EXISTS \"uuid-ossp\"'))
  .then(() => c.query('CREATE EXTENSION IF NOT EXISTS \"pg_trgm\"'))
  .then(() => c.query('CREATE EXTENSION IF NOT EXISTS \"vector\"').catch((e) => console.warn('vector 扩展未安装，跳过：', e.message)))
  .then(() => c.end())
  .then(() => process.exit(0))
  .catch((err) => { console.error(err); process.exit(1) })"

echo "执行数据库迁移..."
./node_modules/.bin/typeorm migration:run -d dist/data-source.js

echo "启动 nginx 与 API 应用（APP_ROLE=${APP_ROLE}）..."
nginx

# node 接管 PID 1：docker stop 的 SIGTERM 直达应用，触发优雅关停
exec node dist/main.js

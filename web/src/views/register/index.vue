<!--
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 租户自助注册页（公开根路由）：邮箱验证码校验 + 创建个人/企业租户并默认开通永久免费套餐
-->
<script setup lang="ts">
import { Lock, Message, OfficeBuilding, Ticket, User } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { onBeforeUnmount, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'

import { registerTenantApi, sendRegisterEmailCodeApi } from '@/api/auth'
import logoUrl from '@/assets/brand/nova-logo.png'
import AuthBrandShowcase from '@/components/brand/AuthBrandShowcase.vue'
import { BRAND_NAME } from '@/config/brand'
import { useAuthStore } from '@/stores/auth'

defineOptions({ name: 'TenantRegister' })

const router = useRouter()
const auth = useAuthStore()

const form = reactive({
  email: '',
  emailCode: '',
  username: '',
  password: '',
  tenantName: '',
  tenantType: 'enterprise' as 'personal' | 'enterprise',
})

const sending = ref(false)
const submitting = ref(false)
const countdown = ref(0)
let timer: ReturnType<typeof setInterval> | null = null

onBeforeUnmount(() => {
  if (timer)
    clearInterval(timer)
})

async function handleSendCode(): Promise<void> {
  if (!form.email) {
    ElMessage.warning('请先输入注册邮箱')
    return
  }
  sending.value = true
  try {
    const { data } = await sendRegisterEmailCodeApi(form.email)
    if (data?.devCode) {
      ElMessage.success(`验证码已发送（开发模式验证码：${data.devCode}）`)
    }
    else {
      ElMessage.success('验证码已发送至邮箱，10 分钟内有效')
    }
    countdown.value = 60
    timer = setInterval(() => {
      countdown.value -= 1
      if (countdown.value <= 0 && timer) {
        clearInterval(timer)
        timer = null
      }
    }, 1000)
  }
  catch {
    // 失败提示由 http 拦截器统一弹出
  }
  finally {
    sending.value = false
  }
}

async function handleRegister(): Promise<void> {
  if (!form.email || !form.emailCode || !form.username || !form.password || !form.tenantName) {
    ElMessage.warning('请完整填写注册信息')
    return
  }
  submitting.value = true
  try {
    const { data } = await registerTenantApi({ ...form })
    auth.setLoginToken(data.token)
    ElMessage.success('注册成功，已自动开通永久免费套餐')
    await router.push('/tenant/workspace')
  }
  catch {
    // 失败提示由 http 拦截器统一弹出
  }
  finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="register-page">
    <div class="register-shell">
      <AuthBrandShowcase
        badge="免费开通 · 共享积分"
        headline="开启团队级 AI 智能编标空间"
        subtitle="注册即开通永久免费套餐，每月自动发放共享积分，支持个人快速起标与企业多人协同隔离。"
      />

      <main class="register-panel">
        <div class="register-card">
          <header class="register-brand">
            <img
              :src="logoUrl"
              :alt="BRAND_NAME"
              class="register-logo-img"
              width="40"
              height="40"
            >
            <h1 class="register-title">
              创建租户空间
            </h1>
            <p class="register-subtitle">
              注册 {{ BRAND_NAME }}，立即开通永久免费套餐
            </p>
          </header>

          <form class="register-form" @submit.prevent="handleRegister">
            <el-radio-group v-model="form.tenantType" class="tenant-type-group">
              <el-radio-button value="enterprise">
                企业租户（多人共享）
              </el-radio-button>
              <el-radio-button value="personal">
                个人租户（单人专享）
              </el-radio-button>
            </el-radio-group>

            <el-input
              v-model="form.tenantName"
              size="large"
              :placeholder="form.tenantType === 'enterprise' ? '请输入企业或团队名称' : '请输入个人空间名称'"
              :prefix-icon="OfficeBuilding"
            />
            <el-input
              v-model="form.email"
              size="large"
              placeholder="请输入注册邮箱"
              :prefix-icon="Message"
            />
            <div class="code-row">
              <el-input
                v-model="form.emailCode"
                size="large"
                maxlength="6"
                placeholder="6 位邮箱验证码"
                :prefix-icon="Ticket"
              />
              <el-button
                size="large"
                :disabled="countdown > 0"
                :loading="sending"
                @click="handleSendCode"
              >
                {{ countdown > 0 ? `${countdown}s 后重发` : '获取验证码' }}
              </el-button>
            </div>
            <el-input
              v-model="form.username"
              size="large"
              placeholder="请输入登录账号（全局唯一）"
              :prefix-icon="User"
              autocomplete="username"
            />
            <el-input
              v-model="form.password"
              size="large"
              type="password"
              placeholder="请设置登录密码（至少 6 位）"
              :prefix-icon="Lock"
              show-password
              autocomplete="new-password"
            />

            <el-button
              type="primary"
              size="large"
              class="register-submit"
              :loading="submitting"
              native-type="submit"
            >
              立即注册并开通免费版
            </el-button>

            <div class="register-footer">
              <span>已有账号？</span>
              <router-link to="/login" class="register-login-link">
                返回登录
              </router-link>
            </div>
          </form>
        </div>
      </main>
    </div>
  </div>
</template>

<style scoped>
.register-page {
  min-height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px 16px;
}

.register-shell {
  width: 1000px;
  max-width: 100%;
  min-height: 600px;
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
  border-radius: 16px;
  border: 1px solid var(--n1-card-border);
  background: var(--n1-card-bg);
  box-shadow: 0 20px 50px rgba(15, 23, 42, 0.1);
  overflow: hidden;
}

.register-panel {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 36px 34px;
  background: var(--n1-card-bg);
}

.register-card {
  width: 100%;
  max-width: 390px;
}

.register-brand {
  text-align: left;
  margin-bottom: 22px;
}

.register-logo-img {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  object-fit: cover;
  box-shadow: 0 4px 12px rgba(37, 99, 235, 0.24);
}

.register-title {
  margin: 12px 0 0;
  font-size: 22px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--n1-text-1);
}

.register-subtitle {
  margin: 6px 0 0;
  font-size: 13px;
  color: var(--n1-text-2);
}

.register-form {
  display: flex;
  flex-direction: column;
  gap: 13px;
}

.tenant-type-group {
  display: flex;
  width: 100%;
}

.tenant-type-group :deep(.el-radio-button) {
  flex: 1;
}

.tenant-type-group :deep(.el-radio-button__inner) {
  width: 100%;
}

.code-row {
  display: flex;
  gap: 10px;
}

.register-submit {
  width: 100%;
  height: 42px;
  margin-top: 4px;
  font-weight: 600;
}

.register-footer {
  display: flex;
  justify-content: center;
  gap: 6px;
  font-size: 13px;
  color: var(--n1-text-3);
}

.register-login-link {
  color: var(--n1-color-primary);
  font-weight: 600;
  text-decoration: none;
}

.register-login-link:hover {
  text-decoration: underline;
}

@media (max-width: 960px) {
  .register-shell {
    width: 480px;
    min-height: auto;
    grid-template-columns: minmax(0, 1fr);
  }

  .register-panel {
    padding: 24px 24px 30px;
  }

  .register-logo-img {
    display: none;
  }

  .register-title {
    margin-top: 0;
  }

  .register-card {
    max-width: 100%;
  }
}

@media (max-width: 480px) {
  .register-panel {
    padding: 22px 18px 26px;
  }

  .tenant-type-group {
    flex-direction: column;
  }

  .tenant-type-group :deep(.el-radio-button__inner) {
    border-radius: var(--n1-radius-small) !important;
    border-left: 1px solid var(--n1-border);
  }

  .tenant-type-group :deep(.el-radio-button + .el-radio-button) {
    margin-top: 8px;
  }
}
</style>

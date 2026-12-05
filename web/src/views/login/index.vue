<!--
 * 作者: Harley-xk
 * 创建: 2026-09-28
 *
 * 描述: 登录页（根级路由，不进主布局）：账号口令登录，redirect 参数回带；nova-bid-agent 智标蓝分栏门面
 * 文案契约（浏览器 e2e 依赖）：placeholder「请输入登录账号 / 请输入登录密码」、按钮「登 录」
-->
<script setup lang="ts">
import { Lock, User } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import logoUrl from '@/assets/brand/nova-logo.png'
import AuthBrandShowcase from '@/components/brand/AuthBrandShowcase.vue'
import { BRAND_NAME, BRAND_TAGLINE } from '@/config/brand'
import { useAuthStore } from '@/stores/auth'

defineOptions({ name: 'Login' })

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const form = reactive({
  username: '',
  password: '',
})

const loading = ref(false)

/** 登录：成功后回带 redirect 跳转（守卫将在此后的首次导航拉取权限信息） */
async function handleLogin(): Promise<void> {
  if (!form.username || !form.password) {
    ElMessage.warning('请输入登录账号与登录密码')
    return
  }
  loading.value = true
  try {
    await auth.login(form.username, form.password)
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/'
    await router.push(redirect)
  }
  catch {
    // 失败提示已由 http 层统一弹出（携带后端业务 message），此处仅停留登录页
  }
  finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="login-page">
    <div class="login-shell">
      <AuthBrandShowcase />

      <main class="login-panel">
        <div class="login-card">
          <header class="login-brand">
            <img
              :src="logoUrl"
              :alt="BRAND_NAME"
              class="login-logo-img"
              width="44"
              height="44"
            >
            <h1 class="login-title">
              {{ BRAND_NAME }}
            </h1>
            <p class="login-subtitle">
              {{ BRAND_TAGLINE }}
            </p>
          </header>

          <form class="login-form" @submit.prevent="handleLogin">
            <div class="field-group">
              <label class="field-label" for="login-username">登录账号</label>
              <el-input
                id="login-username"
                v-model="form.username"
                size="large"
                name="username"
                placeholder="请输入登录账号"
                :prefix-icon="User"
                autocomplete="username"
              />
            </div>

            <div class="field-group">
              <label class="field-label" for="login-password">登录密码</label>
              <el-input
                id="login-password"
                v-model="form.password"
                size="large"
                type="password"
                name="password"
                placeholder="请输入登录密码"
                :prefix-icon="Lock"
                show-password
                autocomplete="current-password"
                @keyup.enter="handleLogin"
              />
            </div>

            <el-button
              type="primary"
              size="large"
              class="login-submit"
              :loading="loading"
              native-type="submit"
            >
              登 录
            </el-button>

            <div class="login-footer">
              <span>还没有租户账号？</span>
              <router-link to="/register" class="login-register-link">
                立即免费注册
              </router-link>
            </div>
          </form>
        </div>
      </main>
    </div>
  </div>
</template>

<style scoped>
.login-page {
  min-height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px 16px;
}

.login-shell {
  width: 960px;
  max-width: 100%;
  min-height: 560px;
  display: grid;
  grid-template-columns: minmax(0, 1.12fr) minmax(0, 1fr);
  border-radius: 16px;
  border: 1px solid var(--n1-card-border);
  background: var(--n1-card-bg);
  box-shadow: 0 20px 50px rgba(15, 23, 42, 0.1);
  overflow: hidden;
}

.login-panel {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 40px 36px;
  background: var(--n1-card-bg);
}

.login-card {
  width: 100%;
  max-width: 340px;
}

.login-brand {
  text-align: left;
  margin-bottom: 28px;
}

.login-logo-img {
  width: 44px;
  height: 44px;
  border-radius: 11px;
  object-fit: cover;
  box-shadow: 0 4px 12px rgba(37, 99, 235, 0.24);
}

.login-title {
  margin: 14px 0 0;
  font-size: 24px;
  font-weight: 800;
  letter-spacing: -0.025em;
  color: var(--n1-text-1);
}

.login-subtitle {
  margin: 6px 0 0;
  font-size: 13px;
  color: var(--n1-text-2);
}

.login-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.field-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.field-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--n1-text-1);
}

.login-submit {
  margin-top: 6px;
  width: 100%;
  height: 42px;
  font-weight: 600;
  letter-spacing: 0.06em;
}

.login-footer {
  display: flex;
  justify-content: center;
  gap: 6px;
  margin-top: 4px;
  font-size: 13px;
  color: var(--n1-text-3);
}

.login-register-link {
  color: var(--n1-color-primary);
  font-weight: 600;
  text-decoration: none;
}

.login-register-link:hover {
  text-decoration: underline;
}

@media (max-width: 960px) {
  .login-shell {
    width: 460px;
    min-height: auto;
    grid-template-columns: minmax(0, 1fr);
  }

  .login-panel {
    padding: 24px 24px 30px;
  }

  .login-brand {
    display: none;
  }

  .login-card {
    max-width: 100%;
  }
}
</style>

<!--
 * 作者: Harley-xk
 * 创建: 2026-09-28
 *
 * 描述: 顶栏用户区默认组件（layout:header-user 槽位兜底）：用户昵称 + 首字头像 + 退出登录下拉
   契约：根元素保留 .user-entry 类（登录链路 e2e 选择器依赖）
-->
<template>
  <el-dropdown class="user-entry" trigger="click" @command="handleCommand">
    <span class="user-trigger">
      <span class="n1-avatar">{{ avatarText }}</span>
      <span class="n1-user-name">{{ auth.user?.nickname ?? auth.user?.username ?? '未登录' }}</span>
      <el-icon :size="12">
        <ArrowDown />
      </el-icon>
    </span>
    <template #dropdown>
      <el-dropdown-menu>
        <el-dropdown-item command="profile">
          个人中心
        </el-dropdown-item>
        <el-dropdown-item command="logout" divided>
          退出登录
        </el-dropdown-item>
      </el-dropdown-menu>
    </template>
  </el-dropdown>
</template>

<script setup lang="ts">
import { ArrowDown } from '@element-plus/icons-vue'
import { ElMessageBox } from 'element-plus'
import { computed } from 'vue'
import { useRouter } from 'vue-router'

import { useAuthStore } from '@/stores/auth'

const router = useRouter()
const auth = useAuthStore()

/** 首字头像：昵称 / 用户名首字，兜底「客」 */
const avatarText = computed(() => {
  const name = auth.user?.nickname ?? auth.user?.username ?? ''
  return name ? name.charAt(0) : '客'
})

async function handleCommand(command: string | number | object): Promise<void> {
  if (command === 'profile') {
    await router.push('/profile')
    return
  }
  if (command !== 'logout') {
    return
  }
  try {
    await ElMessageBox.confirm('确定退出登录吗？', '提示', {
      confirmButtonText: '退出',
      cancelButtonText: '取消',
      type: 'warning',
    })
  }
  catch {
    return // 用户取消
  }
  await auth.logout()
  // 页签清理由守卫的登出联动承担（beforeEach 检测无 token 即 reset）
  await router.push('/login')
}
</script>

<style scoped>
.user-entry {
  display: inline-flex;
  align-items: center;
}

.user-trigger {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 3px 10px 3px 4px;
  border-radius: 20px;
  border: 1px solid var(--n1-card-border);
  background: var(--n1-card-bg);
  cursor: pointer;
  transition:
    background-color 0.18s ease,
    border-color 0.18s ease;
}

.user-trigger:hover {
  background: var(--n1-surface-subtle);
  border-color: rgba(37, 99, 235, 0.26);
}

.user-trigger:focus-visible {
  outline: none;
  box-shadow: var(--n1-focus-ring);
}

.n1-avatar {
  width: 28px;
  height: 28px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  font-size: 13px;
  font-weight: 700;
  color: #fff;
  background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%);
}

.n1-user-name {
  font-size: 13px;
  font-weight: 500;
  color: var(--n1-text-1);
}
</style>

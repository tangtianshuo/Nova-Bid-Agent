<!--
 * 作者: Antigravity
 * 创建: 2026-11-26
 *
 * 描述: 租户级配置覆盖管理页：维护默认暗标样式、导出审批阈值、禁用词与 AES-256-GCM 加密凭据
-->
<template>
  <div class="page-container">
    <el-card>
      <div class="toolbar">
        <div>
          <div class="title">
            租户专属配置（Tenant Config）
          </div>
          <div class="subtitle">
            支持按租户覆写编标业务参数；标记为「敏感加密」的配置自动以 AES-256-GCM 密文落库且列表脱敏。
          </div>
        </div>
        <el-button v-hasPermi="'tenant:subscription:self'" type="primary" @click="openDialog()">
          新增 / 更新配置
        </el-button>
      </div>
    </el-card>

    <el-card class="table-card">
      <N1Table :columns="columns" :data="list" :loading="loading" persist-key="TenantConfigTable">
        <template #isSecret="{ row }">
          <el-tag :type="row.isSecret ? 'warning' : 'info'" size="small">
            {{ row.isSecret ? '加密脱敏' : '明文 JSON' }}
          </el-tag>
        </template>
        <template #configValue="{ row }">
          <code class="json-preview">{{ JSON.stringify(row.configValue) }}</code>
        </template>
        <template #action="{ row }">
          <el-button v-hasPermi="'tenant:subscription:self'" link type="primary" @click="openDialog(row)">
            编辑
          </el-button>
          <el-button v-hasPermi="'tenant:subscription:self'" link type="danger" @click="handleDelete(row)">
            删除
          </el-button>
        </template>
      </N1Table>
    </el-card>

    <el-dialog v-model="dialogVisible" title="配置租户参数" width="540px" :close-on-click-modal="false">
      <el-form ref="formRef" :model="form" :rules="rules" label-width="100px">
        <el-form-item label="配置键" prop="configKey">
          <el-input
            v-model="form.configKey"
            placeholder="如 bid.export.approval_enabled"
            :disabled="editing"
          />
        </el-form-item>
        <el-form-item label="敏感加密">
          <el-switch v-model="form.isSecret" />
          <span class="hint-text">开启后采用 AES-256-GCM 加密存储，列表仅展示 ******</span>
        </el-form-item>
        <el-form-item label="配置值(JSON)" prop="valueText">
          <el-input
            v-model="form.valueText"
            type="textarea"
            :rows="5"
            placeholder="{&quot;enabled&quot;: true, &quot;wordThreshold&quot;: 10000}"
          />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="form.remark" placeholder="可选说明" maxlength="200" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">
          取消
        </el-button>
        <el-button type="primary" :loading="submitting" @click="handleSubmit">
          保存
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus'
import { onMounted, reactive, ref } from 'vue'

import {
  deleteTenantConfig,
  getTenantConfigList,
  upsertTenantConfig,
  type TenantConfigVO,
} from '@/api/tenant/config'
import N1Table from '@/components/N1Table/index.vue'
import type { N1TableColumn } from '@/components/N1Table/types'
import { dateTimeFormatter } from '@/utils/format'

defineOptions({ name: 'TenantConfig' })

const columns: N1TableColumn[] = [
  { field: 'configKey', title: '配置键', minWidth: 200 },
  { field: 'isSecret', title: '安全级别', width: 110, slot: 'isSecret' },
  { field: 'configValue', title: '配置值', minWidth: 240, slot: 'configValue' },
  { field: 'remark', title: '备注', minWidth: 160 },
  { field: 'updateTime', title: '更新时间', minWidth: 170, formatter: dateTimeFormatter },
  { field: 'action', title: '操作', width: 130, fixed: 'right', slot: 'action' },
]

const loading = ref(false)
const list = ref<TenantConfigVO[]>([])
const dialogVisible = ref(false)
const editing = ref(false)
const submitting = ref(false)
const formRef = ref<FormInstance>()

const form = reactive({
  configKey: '',
  isSecret: false,
  valueText: '{}',
  remark: '',
})

const rules: FormRules = {
  configKey: [
    { required: true, message: '请输入配置键', trigger: 'blur' },
    { pattern: /^[a-z][a-z0-9._-]*$/, message: '须以小写字母开头，仅含字母/数字/./_/-', trigger: 'blur' },
  ],
  valueText: [{ required: true, message: '请输入合法 JSON 对象', trigger: 'blur' }],
}

onMounted(() => {
  loadList()
})

async function loadList(): Promise<void> {
  loading.value = true
  try {
    list.value = await getTenantConfigList()
  }
  finally {
    loading.value = false
  }
}

function openDialog(row?: TenantConfigVO): void {
  editing.value = Boolean(row)
  form.configKey = row?.configKey ?? ''
  form.isSecret = row?.isSecret ?? false
  form.valueText = row && !row.isSecret ? JSON.stringify(row.configValue, null, 2) : '{}'
  form.remark = row?.remark ?? ''
  dialogVisible.value = true
}

async function handleSubmit(): Promise<void> {
  const valid = await formRef.value?.validate().then(() => true).catch(() => false)
  if (!valid)
    return
  let parsed: Record<string, unknown>
  try {
    const raw = JSON.parse(form.valueText) as unknown
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      ElMessage.warning('配置值必须是 JSON 对象（如 {"enabled": true}）')
      return
    }
    parsed = raw as Record<string, unknown>
  }
  catch {
    ElMessage.warning('JSON 语法格式有误，请检查')
    return
  }

  submitting.value = true
  try {
    await upsertTenantConfig({
      configKey: form.configKey,
      configValue: parsed,
      isSecret: form.isSecret,
      remark: form.remark || undefined,
    })
    ElMessage.success('保存成功')
    dialogVisible.value = false
    await loadList()
  }
  finally {
    submitting.value = false
  }
}

async function handleDelete(row: TenantConfigVO): Promise<void> {
  const ok = await ElMessageBox.confirm(`确定删除配置项「${row.configKey}」吗？`, '提示', {
    type: 'warning',
  }).then(() => true).catch(() => false)
  if (!ok)
    return
  await deleteTenantConfig(row.configKey)
  ElMessage.success('删除成功')
  await loadList()
}
</script>

<style scoped>
.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.title {
  font-size: 15px;
  font-weight: 600;
  color: var(--n1-text-1);
}

.subtitle {
  margin-top: 4px;
  font-size: 13px;
  color: var(--n1-text-2);
}

.table-card {
  margin-top: 16px;
}

.json-preview {
  font-size: 12px;
  color: var(--n1-text-2);
}

.hint-text {
  margin-left: 10px;
  font-size: 12px;
  color: var(--n1-text-3);
}
</style>

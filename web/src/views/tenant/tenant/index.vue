<!--
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 平台租户管理页：租户分页搜索、平台代开创建、编辑启停、删除空租户与手工调整永久积分
-->
<template>
  <div class="page-container">
    <el-card>
      <el-form class="search-bar" inline :model="queryParam" @submit.prevent>
        <el-form-item label="租户名称">
          <el-input v-model="queryParam.name" placeholder="名称模糊匹配" clearable @keyup.enter="handleQuery" />
        </el-form-item>
        <el-form-item label="租户编码">
          <el-input v-model="queryParam.code" placeholder="编码模糊匹配" clearable @keyup.enter="handleQuery" />
        </el-form-item>
        <el-form-item label="类型">
          <el-select v-model="queryParam.tenantType" placeholder="全部" clearable style="width: 120px">
            <el-option label="企业租户" value="enterprise" />
            <el-option label="个人租户" value="personal" />
          </el-select>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" @click="handleQuery">
            查询
          </el-button>
          <el-button @click="handleReset">
            重置
          </el-button>
          <el-button v-hasPermi="'tenant:tenant:create'" type="primary" @click="openCreate">
            新增租户
          </el-button>
        </el-form-item>
      </el-form>
    </el-card>

    <el-card class="table-card">
      <N1Table :columns="columns" :data="tableData" :loading="loading">
        <template #tenantType="{ row }">
          <el-tag :type="row.isPlatform ? 'warning' : row.tenantType === 'enterprise' ? 'primary' : 'info'">
            {{ row.isPlatform ? '平台' : row.tenantType === 'enterprise' ? '企业' : '个人' }}
          </el-tag>
        </template>
        <template #status="{ row }">
          <el-tag :type="row.status ? 'success' : 'danger'">
            {{ row.status ? '启用' : '停用' }}
          </el-tag>
        </template>
        <template #action="{ row }">
          <el-button v-hasPermi="'tenant:tenant:update'" link type="primary" @click="openEdit(row)">
            编辑
          </el-button>
          <el-button v-hasPermi="'tenant:tenant:update'" link type="success" @click="openAiConfig(row)">
            AI 配置
          </el-button>
          <el-button v-hasPermi="'tenant:credit:adjust'" link type="warning" @click="openAdjust(row)">
            调积分
          </el-button>
          <el-button
            v-if="!row.isPlatform"
            v-hasPermi="'tenant:tenant:delete'"
            link
            type="danger"
            @click="handleDelete(row)"
          >
            删除
          </el-button>
        </template>
      </N1Table>

      <el-pagination
        class="pagination-bar"
        layout="total, sizes, prev, pager, next, jumper"
        :total="total"
        :current-page="queryParam.pageNo"
        :page-size="queryParam.pageSize"
        :page-sizes="[10, 20, 50]"
        @current-change="handlePageChange"
        @size-change="handleSizeChange"
      />
    </el-card>

    <el-dialog v-model="dialogVisible" :title="editId ? '编辑租户' : '新增租户（平台代开）'" width="520px">
      <el-form :model="form" label-width="100px">
        <el-form-item label="租户编码" required>
          <el-input v-model="form.code" :disabled="Boolean(editId)" placeholder="创建后不可修改" />
        </el-form-item>
        <el-form-item label="租户名称" required>
          <el-input v-model="form.name" placeholder="请输入租户名称" />
        </el-form-item>
        <el-form-item label="租户类型">
          <el-select v-model="form.tenantType" style="width: 100%">
            <el-option label="企业租户" value="enterprise" />
            <el-option label="个人租户" value="personal" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="editId" label="状态">
          <el-switch v-model="form.status" active-text="启用" inactive-text="停用" />
        </el-form-item>
        <el-form-item v-if="!editId" label="初始管理员">
          <el-input v-model="form.adminUsername" placeholder="可选：同时创建租户管理员账号" />
        </el-form-item>
        <el-form-item v-if="!editId && form.adminUsername" label="管理员口令">
          <el-input v-model="form.adminPassword" type="password" placeholder="可选，默认 admin123" show-password />
        </el-form-item>
        <el-form-item label="联系邮箱">
          <el-input v-model="form.contactEmail" placeholder="可选" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="form.remark" type="textarea" :rows="2" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">
          取消
        </el-button>
        <el-button type="primary" :loading="saving" @click="handleSave">
          确定
        </el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="adjustVisible" title="手工调整永久奖励积分" width="440px">
      <el-form :model="adjustForm" label-width="90px">
        <el-form-item label="目标租户">
          <span>{{ adjustTargetName }}</span>
        </el-form-item>
        <el-form-item label="调整值" required>
          <el-input-number v-model="adjustForm.amount" :step="100" style="width: 100%" />
        </el-form-item>
        <el-form-item label="调整原因" required>
          <el-input v-model="adjustForm.remark" type="textarea" :rows="2" placeholder="必填，将记入永久积分审计流水" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="adjustVisible = false">
          取消
        </el-button>
        <el-button type="primary" :loading="adjustSaving" @click="handleAdjustSave">
          确认调整
        </el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="aiVisible" title="配置租户 AI 网关（New-API / OpenAI 兼容多模态）" width="600px">
      <el-alert
        type="info"
        :closable="false"
        show-icon
        style="margin-bottom: 14px"
        title="默认使用统一主网关 Base URL 与 API Key 调度对话/推理/生图/向量模型；生图与向量均可按需自由修改独立地址与密钥。"
      />
      <el-form :model="aiForm" label-width="115px">
        <el-form-item label="目标租户">
          <strong>{{ aiTargetName }}</strong>
        </el-form-item>

        <el-divider content-position="left">
          主网关（对话与推理）
        </el-divider>
        <el-form-item label="主网关地址">
          <el-input v-model="aiForm.baseUrl" placeholder="例如 https://newapi.example.com/v1" clearable />
        </el-form-item>
        <el-form-item label="主 API Key">
          <el-input
            v-model="aiForm.apiKey"
            type="password"
            show-password
            :placeholder="aiForm.hasApiKey ? `已配置（${aiForm.maskedApiKey}），留空保留原密钥` : '请输入 sk-...'"
          />
        </el-form-item>
        <el-form-item v-if="aiForm.hasApiKey" label="清除主密钥">
          <el-checkbox v-model="aiForm.clearApiKey">
            清空主 API Key（恢复使用平台默认配置）
          </el-checkbox>
        </el-form-item>
        <el-form-item label="默认对话模型">
          <el-input v-model="aiForm.model" placeholder="例如 deepseek-chat / gpt-4o-mini" clearable />
        </el-form-item>
        <el-form-item label="推理规划模型">
          <el-input v-model="aiForm.reasoningModel" placeholder="可选，用于大纲/附表规划，如 deepseek-reasoner" clearable />
        </el-form-item>

        <el-divider content-position="left">
          文生图模型（默认复用主网关）
        </el-divider>
        <el-form-item label="生图模型名">
          <el-input v-model="aiForm.imageModel" placeholder="例如 gpt-image-1 / flux-pro / wanx-v1" clearable />
        </el-form-item>
        <el-form-item label="默认图片尺寸">
          <el-select v-model="aiForm.imageSize" placeholder="默认 1024x1024" clearable style="width: 100%">
            <el-option label="1024x1024（标准方图）" value="1024x1024" />
            <el-option label="1280x720（工程横幅 16:9）" value="1280x720" />
            <el-option label="1792x1024（宽幅场布图）" value="1792x1024" />
          </el-select>
        </el-form-item>
        <el-form-item label="独立生图地址">
          <el-input v-model="aiForm.imageBaseUrl" placeholder="留空默认复用主网关地址，可自由修改" clearable />
        </el-form-item>
        <el-form-item label="独立生图 Key">
          <el-input
            v-model="aiForm.imageApiKey"
            type="password"
            show-password
            :placeholder="aiForm.hasImageApiKey ? `已配置独立 Key（${aiForm.maskedImageApiKey}）` : '留空默认复用主 API Key'"
          />
        </el-form-item>
        <el-form-item v-if="aiForm.hasImageApiKey" label="清除生图 Key">
          <el-checkbox v-model="aiForm.clearImageApiKey">
            清空独立生图 Key（恢复复用主 API Key）
          </el-checkbox>
        </el-form-item>

        <el-divider content-position="left">
          知识库向量模型（默认复用主网关）
        </el-divider>
        <el-form-item label="向量模型名">
          <el-input v-model="aiForm.embeddingModel" placeholder="例如 text-embedding-3-small / bge-m3" clearable />
        </el-form-item>
        <el-form-item label="独立向量地址">
          <el-input v-model="aiForm.embeddingBaseUrl" placeholder="留空默认复用主网关地址，可自由修改" clearable />
        </el-form-item>
        <el-form-item label="独立向量 Key">
          <el-input
            v-model="aiForm.embeddingApiKey"
            type="password"
            show-password
            :placeholder="aiForm.hasEmbeddingApiKey ? `已配置独立 Key（${aiForm.maskedEmbeddingApiKey}）` : '留空默认复用主 API Key'"
          />
        </el-form-item>
        <el-form-item v-if="aiForm.hasEmbeddingApiKey" label="清除向量 Key">
          <el-checkbox v-model="aiForm.clearEmbeddingApiKey">
            清空独立向量 Key（恢复复用主 API Key）
          </el-checkbox>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :loading="aiTesting" @click="handleAiTest">
          测试连通性
        </el-button>
        <el-button @click="aiVisible = false">
          取消
        </el-button>
        <el-button type="primary" :loading="aiSaving" @click="handleAiSave">
          保存配置
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ElMessage, ElMessageBox } from 'element-plus'
import { onMounted, reactive, ref } from 'vue'

import { adjustCredits } from '@/api/tenant/credit'
import {
  createTenant,
  deleteTenant,
  getTenantAiConfig,
  getTenantPage,
  saveTenantAiConfig,
  testTenantAiConfig,
  updateTenant,
} from '@/api/tenant/tenant'
import type { TenantType, TenantVO } from '@/api/tenant/tenant'
import N1Table from '@/components/N1Table/index.vue'
import type { N1TableColumn } from '@/components/N1Table/types'
import { dateTimeFormatter } from '@/utils/format'

defineOptions({ name: 'TenantList' })

const columns: N1TableColumn[] = [
  { field: 'code', title: '租户编码', width: 140 },
  { field: 'name', title: '租户名称', minWidth: 160 },
  { field: 'tenantType', title: '类型', width: 90, slot: 'tenantType' },
  { field: 'planName', title: '当前套餐', width: 140 },
  { field: 'userCount', title: '成员数', width: 90, align: 'right' },
  { field: 'creditBalance', title: '可用积分', width: 100, align: 'right' },
  { field: 'status', title: '状态', width: 80, slot: 'status' },
  { field: 'createTime', title: '创建时间', minWidth: 170, formatter: dateTimeFormatter },
  { field: 'action', title: '操作', width: 245, fixed: 'right', slot: 'action' },
]

const loading = ref(false)
const tableData = ref<TenantVO[]>([])
const total = ref(0)

const queryParam = reactive({
  pageNo: 1,
  pageSize: 10,
  name: '',
  code: '',
  tenantType: undefined as TenantType | undefined,
})

const dialogVisible = ref(false)
const saving = ref(false)
const editId = ref('')
const form = reactive({
  code: '',
  name: '',
  tenantType: 'enterprise' as TenantType,
  status: true,
  contactEmail: '',
  remark: '',
  adminUsername: '',
  adminPassword: '',
})

const adjustVisible = ref(false)
const adjustSaving = ref(false)
const adjustTargetName = ref('')
const adjustForm = reactive({ tenantId: '', amount: 100, remark: '' })

const aiVisible = ref(false)
const aiSaving = ref(false)
const aiTesting = ref(false)
const aiTargetId = ref('')
const aiTargetName = ref('')
const aiForm = reactive({
  baseUrl: '',
  apiKey: '',
  clearApiKey: false,
  model: '',
  reasoningModel: '',
  hasApiKey: false,
  maskedApiKey: '',
  imageModel: '',
  imageSize: '',
  imageBaseUrl: '',
  imageApiKey: '',
  clearImageApiKey: false,
  hasImageApiKey: false,
  maskedImageApiKey: '',
  embeddingModel: '',
  embeddingBaseUrl: '',
  embeddingApiKey: '',
  clearEmbeddingApiKey: false,
  hasEmbeddingApiKey: false,
  maskedEmbeddingApiKey: '',
})

onMounted(loadTable)

async function loadTable(): Promise<void> {
  loading.value = true
  try {
    const page = await getTenantPage({
      pageNo: queryParam.pageNo,
      pageSize: queryParam.pageSize,
      name: queryParam.name || undefined,
      code: queryParam.code || undefined,
      tenantType: queryParam.tenantType,
    })
    tableData.value = page.list
    total.value = page.total
  }
  finally {
    loading.value = false
  }
}

function handleQuery(): void {
  queryParam.pageNo = 1
  loadTable()
}

function handleReset(): void {
  queryParam.name = ''
  queryParam.code = ''
  queryParam.tenantType = undefined
  handleQuery()
}

function handlePageChange(pageNo: number): void {
  queryParam.pageNo = pageNo
  loadTable()
}

function handleSizeChange(pageSize: number): void {
  queryParam.pageSize = pageSize
  queryParam.pageNo = 1
  loadTable()
}

function openCreate(): void {
  editId.value = ''
  Object.assign(form, {
    code: '',
    name: '',
    tenantType: 'enterprise',
    status: true,
    contactEmail: '',
    remark: '',
    adminUsername: '',
    adminPassword: '',
  })
  dialogVisible.value = true
}

function openEdit(row: TenantVO): void {
  editId.value = row.id
  Object.assign(form, {
    code: row.code,
    name: row.name,
    tenantType: row.tenantType,
    status: row.status,
    contactEmail: row.contactEmail ?? '',
    remark: row.remark ?? '',
    adminUsername: '',
    adminPassword: '',
  })
  dialogVisible.value = true
}

async function handleSave(): Promise<void> {
  saving.value = true
  try {
    if (editId.value) {
      await updateTenant({
        id: editId.value,
        name: form.name,
        tenantType: form.tenantType,
        status: form.status,
        contactEmail: form.contactEmail || undefined,
        remark: form.remark || undefined,
      })
      ElMessage.success('更新成功')
    }
    else {
      await createTenant({
        code: form.code,
        name: form.name,
        tenantType: form.tenantType,
        contactEmail: form.contactEmail || undefined,
        remark: form.remark || undefined,
        adminUsername: form.adminUsername || undefined,
        adminPassword: form.adminPassword || undefined,
      })
      ElMessage.success('创建成功')
    }
    dialogVisible.value = false
    await loadTable()
  }
  finally {
    saving.value = false
  }
}

async function handleDelete(row: TenantVO): Promise<void> {
  const ok = await ElMessageBox.confirm(`确定删除租户「${row.name}」吗？（仅空租户可删）`, '提示', { type: 'warning' })
    .then(() => true)
    .catch(() => false)
  if (!ok)
    return
  await deleteTenant(row.id)
  ElMessage.success('删除成功')
  await loadTable()
}

function openAdjust(row: TenantVO): void {
  adjustTargetName.value = row.name
  adjustForm.tenantId = row.id
  adjustForm.amount = 100
  adjustForm.remark = ''
  adjustVisible.value = true
}

async function handleAdjustSave(): Promise<void> {
  if (!adjustForm.remark.trim()) {
    ElMessage.warning('请填写调整原因')
    return
  }
  adjustSaving.value = true
  try {
    await adjustCredits({ ...adjustForm })
    ElMessage.success('积分调整成功')
    adjustVisible.value = false
    await loadTable()
  }
  finally {
    adjustSaving.value = false
  }
}

async function openAiConfig(row: TenantVO): Promise<void> {
  aiTargetId.value = row.id
  aiTargetName.value = row.name
  aiForm.apiKey = ''
  aiForm.clearApiKey = false
  aiForm.imageApiKey = ''
  aiForm.clearImageApiKey = false
  aiForm.embeddingApiKey = ''
  aiForm.clearEmbeddingApiKey = false
  const cfg = await getTenantAiConfig(row.id)
  aiForm.baseUrl = cfg.baseUrl
  aiForm.model = cfg.model
  aiForm.reasoningModel = cfg.reasoningModel
  aiForm.hasApiKey = cfg.hasApiKey
  aiForm.maskedApiKey = cfg.maskedApiKey
  aiForm.imageModel = cfg.imageModel
  aiForm.imageSize = cfg.imageSize
  aiForm.imageBaseUrl = cfg.imageBaseUrl
  aiForm.hasImageApiKey = cfg.hasImageApiKey
  aiForm.maskedImageApiKey = cfg.maskedImageApiKey
  aiForm.embeddingModel = cfg.embeddingModel
  aiForm.embeddingBaseUrl = cfg.embeddingBaseUrl
  aiForm.hasEmbeddingApiKey = cfg.hasEmbeddingApiKey
  aiForm.maskedEmbeddingApiKey = cfg.maskedEmbeddingApiKey
  aiVisible.value = true
}

function buildAiPayload() {
  return {
    baseUrl: aiForm.baseUrl.trim(),
    apiKey: aiForm.apiKey.trim() || undefined,
    clearApiKey: aiForm.clearApiKey,
    model: aiForm.model.trim(),
    reasoningModel: aiForm.reasoningModel.trim(),
    imageModel: aiForm.imageModel.trim(),
    imageSize: aiForm.imageSize.trim(),
    imageBaseUrl: aiForm.imageBaseUrl.trim(),
    imageApiKey: aiForm.imageApiKey.trim() || undefined,
    clearImageApiKey: aiForm.clearImageApiKey,
    embeddingModel: aiForm.embeddingModel.trim(),
    embeddingBaseUrl: aiForm.embeddingBaseUrl.trim(),
    embeddingApiKey: aiForm.embeddingApiKey.trim() || undefined,
    clearEmbeddingApiKey: aiForm.clearEmbeddingApiKey,
  }
}

async function handleAiTest(): Promise<void> {
  aiTesting.value = true
  try {
    const res = await testTenantAiConfig(aiTargetId.value, buildAiPayload())
    if (res.ok)
      ElMessage.success(res.message)
    else
      ElMessage.error(res.message)
  }
  finally {
    aiTesting.value = false
  }
}

async function handleAiSave(): Promise<void> {
  aiSaving.value = true
  try {
    await saveTenantAiConfig(aiTargetId.value, buildAiPayload())
    ElMessage.success('租户 AI 网关配置已保存（密钥已加密存储）')
    aiVisible.value = false
  }
  finally {
    aiSaving.value = false
  }
}
</script>

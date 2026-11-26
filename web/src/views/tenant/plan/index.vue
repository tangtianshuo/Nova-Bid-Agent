<!--
 * 作者: Antigravity
 * 创建: 2026-11-25
 *
 * 描述: 平台订阅套餐管理页：套餐分页、新增/编辑套餐配额与功能开关及上下架
-->
<template>
  <div class="page-container">
    <el-card>
      <el-form class="search-bar" inline :model="queryParam" @submit.prevent>
        <el-form-item label="套餐名称">
          <el-input v-model="queryParam.name" placeholder="名称模糊匹配" clearable @keyup.enter="handleQuery" />
        </el-form-item>
        <el-form-item label="状态">
          <el-select v-model="queryParam.status" placeholder="全部" clearable style="width: 120px">
            <el-option label="在售" value="on" />
            <el-option label="已下架" value="off" />
          </el-select>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" @click="handleQuery">
            查询
          </el-button>
          <el-button @click="handleReset">
            重置
          </el-button>
          <el-button v-hasPermi="'tenant:plan:create'" type="primary" @click="openCreate">
            新增套餐
          </el-button>
        </el-form-item>
      </el-form>
    </el-card>

    <el-card class="table-card">
      <N1Table :columns="columns" :data="tableData" :loading="loading">
        <template #status="{ row }">
          <el-tag :type="row.status === 'on' ? 'success' : 'info'">
            {{ row.status === 'on' ? '在售' : '下架' }}
          </el-tag>
        </template>
        <template #action="{ row }">
          <el-button v-hasPermi="'tenant:plan:update'" link type="primary" @click="openEdit(row)">
            编辑
          </el-button>
          <el-button v-hasPermi="'tenant:plan:delete'" link type="danger" @click="handleDelete(row)">
            删除
          </el-button>
        </template>
      </N1Table>

      <el-pagination
        class="pagination-bar"
        layout="total, sizes, prev, pager, next"
        :total="total"
        :current-page="queryParam.pageNo"
        :page-size="queryParam.pageSize"
        @current-change="handlePageChange"
        @size-change="handleSizeChange"
      />
    </el-card>

    <el-dialog v-model="dialogVisible" :title="editId ? '编辑套餐' : '新增套餐'" width="540px">
      <el-form :model="form" label-width="110px">
        <el-form-item label="套餐编码" required>
          <el-input v-model="form.code" :disabled="Boolean(editId)" />
        </el-form-item>
        <el-form-item label="套餐名称" required>
          <el-input v-model="form.name" />
        </el-form-item>
        <el-form-item v-if="!editId" label="档位 / 周期">
          <el-space>
            <el-select v-model="form.tierCode" style="width: 130px">
              <el-option label="免费" value="free" />
              <el-option label="基础" value="basic" />
              <el-option label="专业" value="pro" />
              <el-option label="企业" value="enterprise" />
            </el-select>
            <el-select v-model="form.periodType" style="width: 130px">
              <el-option label="月付" value="monthly" />
              <el-option label="季付" value="quarterly" />
              <el-option label="年付" value="yearly" />
              <el-option label="永久" value="permanent" />
            </el-select>
            <el-input-number v-model="form.durationMonths" :min="0" style="width: 100px" />
          </el-space>
        </el-form-item>
        <el-form-item label="售价（分）">
          <el-input-number v-model="form.price" :min="0" :step="100" />
        </el-form-item>
        <el-form-item label="成员 / 部门上限">
          <el-space>
            <el-input-number v-model="form.maxUsers" :min="-1" />
            <el-input-number v-model="form.maxDepts" :min="-1" />
          </el-space>
        </el-form-item>
        <el-form-item label="月度共享积分">
          <el-input-number v-model="form.creditsPerPeriod" :min="0" :step="100" />
        </el-form-item>
        <el-form-item label="功能开关">
          <el-checkbox v-model="form.featureApi">
            开放 API
          </el-checkbox>
          <el-checkbox v-model="form.featureSso">
            SSO
          </el-checkbox>
          <el-checkbox v-model="form.featureExport">
            导出
          </el-checkbox>
          <el-checkbox v-model="form.featureBranding">
            自定义品牌
          </el-checkbox>
        </el-form-item>
        <el-form-item label="上下架">
          <el-radio-group v-model="form.status">
            <el-radio value="on">
              在售
            </el-radio>
            <el-radio value="off">
              下架
            </el-radio>
          </el-radio-group>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">
          取消
        </el-button>
        <el-button type="primary" :loading="saving" @click="handleSave">
          保存
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { ElMessage, ElMessageBox } from 'element-plus'
import { onMounted, reactive, ref } from 'vue'

import { createPlan, deletePlan, getPlanPage, updatePlan } from '@/api/tenant/plan'
import type { PlanPeriodType, PlanStatus, PlanTierCode, PlanVO } from '@/api/tenant/plan'
import N1Table from '@/components/N1Table/index.vue'
import type { N1TableColumn } from '@/components/N1Table/types'

defineOptions({ name: 'TenantPlanList' })

const columns: N1TableColumn[] = [
  { field: 'code', title: '编码', width: 150 },
  { field: 'name', title: '名称', minWidth: 150 },
  { field: 'tierCode', title: '档位', width: 100 },
  { field: 'periodType', title: '周期', width: 100 },
  { field: 'price', title: '售价（元）', width: 110, align: 'right', formatter: ({ cellValue }) => (Number(cellValue ?? 0) / 100).toFixed(2) },
  { field: 'maxUsers', title: '成员上限', width: 100, align: 'right', formatter: ({ cellValue }) => Number(cellValue) < 0 ? '不限' : String(cellValue) },
  { field: 'creditsPerPeriod', title: '月积分', width: 100, align: 'right' },
  { field: 'status', title: '状态', width: 80, slot: 'status' },
  { field: 'action', title: '操作', width: 130, fixed: 'right', slot: 'action' },
]

const loading = ref(false)
const tableData = ref<PlanVO[]>([])
const total = ref(0)
const queryParam = reactive({ pageNo: 1, pageSize: 10, name: '', status: undefined as PlanStatus | undefined })

const dialogVisible = ref(false)
const saving = ref(false)
const editId = ref('')
const form = reactive({
  code: '',
  name: '',
  tierCode: 'basic' as PlanTierCode,
  periodType: 'monthly' as PlanPeriodType,
  durationMonths: 1,
  price: 9900,
  maxUsers: 10,
  maxDepts: 10,
  creditsPerPeriod: 1000,
  featureApi: false,
  featureSso: false,
  featureExport: true,
  featureBranding: false,
  status: 'on' as PlanStatus,
})

onMounted(loadTable)

async function loadTable(): Promise<void> {
  loading.value = true
  try {
    const page = await getPlanPage({
      pageNo: queryParam.pageNo,
      pageSize: queryParam.pageSize,
      name: queryParam.name || undefined,
      status: queryParam.status,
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
  queryParam.status = undefined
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
    tierCode: 'basic',
    periodType: 'monthly',
    durationMonths: 1,
    price: 9900,
    maxUsers: 10,
    maxDepts: 10,
    creditsPerPeriod: 1000,
    featureApi: false,
    featureSso: false,
    featureExport: true,
    featureBranding: false,
    status: 'on',
  })
  dialogVisible.value = true
}

function openEdit(row: PlanVO): void {
  editId.value = row.id
  Object.assign(form, {
    code: row.code,
    name: row.name,
    tierCode: row.tierCode,
    periodType: row.periodType,
    durationMonths: row.durationMonths,
    price: row.price,
    maxUsers: row.maxUsers,
    maxDepts: row.maxDepts,
    creditsPerPeriod: row.creditsPerPeriod,
    featureApi: row.featureApi,
    featureSso: row.featureSso,
    featureExport: row.featureExport,
    featureBranding: row.featureBranding,
    status: row.status,
  })
  dialogVisible.value = true
}

async function handleSave(): Promise<void> {
  saving.value = true
  try {
    if (editId.value) {
      await updatePlan({
        id: editId.value,
        name: form.name,
        price: form.price,
        maxUsers: form.maxUsers,
        maxDepts: form.maxDepts,
        creditsPerPeriod: form.creditsPerPeriod,
        featureApi: form.featureApi,
        featureSso: form.featureSso,
        featureExport: form.featureExport,
        featureBranding: form.featureBranding,
        status: form.status,
      })
      ElMessage.success('套餐更新成功')
    }
    else {
      await createPlan({ ...form })
      ElMessage.success('套餐创建成功')
    }
    dialogVisible.value = false
    await loadTable()
  }
  finally {
    saving.value = false
  }
}

async function handleDelete(row: PlanVO): Promise<void> {
  const ok = await ElMessageBox.confirm(`确定删除套餐「${row.name}」吗？`, '提示', { type: 'warning' })
    .then(() => true)
    .catch(() => false)
  if (!ok)
    return
  await deletePlan(row.id)
  ElMessage.success('删除成功')
  await loadTable()
}
</script>

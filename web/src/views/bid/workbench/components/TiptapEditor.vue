<!--
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: Tiptap 富文本标书编辑器封装：支持标题、列表、规范表格、插图、实时字数统计及划词 AI 微调工具条
-->
<template>
  <div class="tiptap-shell">
    <div v-if="editor" class="tiptap-toolbar">
      <div class="toolbar-group">
        <el-button size="small" :type="editor.isActive('heading', { level: 2 }) ? 'primary' : 'default'" @click="editor.chain().focus().toggleHeading({ level: 2 }).run()">
          H2
        </el-button>
        <el-button size="small" :type="editor.isActive('heading', { level: 3 }) ? 'primary' : 'default'" @click="editor.chain().focus().toggleHeading({ level: 3 }).run()">
          H3
        </el-button>
        <el-button size="small" :type="editor.isActive('bold') ? 'primary' : 'default'" @click="editor.chain().focus().toggleBold().run()">
          加粗
        </el-button>
        <el-button size="small" :type="editor.isActive('bulletList') ? 'primary' : 'default'" @click="editor.chain().focus().toggleBulletList().run()">
          无序列表
        </el-button>
        <el-button size="small" @click="insertDefaultTable">
          插入表格
        </el-button>
      </div>

      <div class="toolbar-group">
        <span class="ai-edit-label">划词 AI：</span>
        <el-button size="small" :loading="inlineLoading" @click="triggerInline('rewrite')">
          改写
        </el-button>
        <el-button size="small" :loading="inlineLoading" @click="triggerInline('expand')">
          扩写 150%
        </el-button>
        <el-button size="small" :loading="inlineLoading" @click="triggerInline('shorten')">
          缩写 50%
        </el-button>
        <el-button size="small" :loading="inlineLoading" @click="triggerInline('to_table')">
          转表格
        </el-button>
      </div>
    </div>

    <EditorContent :editor="editor" class="tiptap-content-area" />

    <div class="tiptap-statusbar">
      <span>当前编辑字数：<strong>{{ characterCount }}</strong> 字</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import CharacterCount from '@tiptap/extension-character-count'
import Image from '@tiptap/extension-image'
import { Table } from '@tiptap/extension-table'
import TableCell from '@tiptap/extension-table-cell'
import TableHeader from '@tiptap/extension-table-header'
import TableRow from '@tiptap/extension-table-row'
import StarterKit from '@tiptap/starter-kit'
import { EditorContent, useEditor } from '@tiptap/vue-3'
import { ElMessage } from 'element-plus'
import { computed, onBeforeUnmount, watch } from 'vue'

import type { BidInlineEditAction } from '@/api/bid/chapter'

const props = defineProps<{
  modelValue: string
  inlineLoading?: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [html: string]
  'inline-edit': [payload: { action: BidInlineEditAction, selectedText: string }]
}>()

const editor = useEditor({
  content: props.modelValue || '<p></p>',
  extensions: [
    StarterKit,
    Table.configure({ resizable: true }),
    TableRow,
    TableHeader,
    TableCell,
    Image,
    CharacterCount,
  ],
  onUpdate({ editor: ed }) {
    emit('update:modelValue', ed.getHTML())
  },
})

watch(
  () => props.modelValue,
  (nextHtml) => {
    const ed = editor.value
    if (!ed)
      return
    if (ed.getHTML() !== nextHtml) {
      ed.commands.setContent(nextHtml || '<p></p>', { emitUpdate: false })
    }
  },
)

const characterCount = computed(() => {
  const ed = editor.value
  if (!ed)
    return 0
  const storage = ed.storage as unknown as { characterCount?: { characters?: () => number } }
  return storage.characterCount?.characters?.() ?? 0
})

onBeforeUnmount(() => {
  editor.value?.destroy()
})

function insertDefaultTable(): void {
  editor.value?.chain().focus().insertTable({ rows: 3, cols: 4, withHeaderRow: true }).run()
}

function triggerInline(action: BidInlineEditAction): void {
  const ed = editor.value
  if (!ed)
    return
  const { from, to } = ed.state.selection
  const selectedText = ed.state.doc.textBetween(from, to, '\n').trim()
  if (!selectedText) {
    ElMessage.warning('请先在编辑器中选中需要微调的段落文本')
    return
  }
  emit('inline-edit', { action, selectedText })
}

function getJson(): Record<string, unknown> {
  return (editor.value?.getJSON() as Record<string, unknown>) ?? { type: 'doc', content: [] }
}

function insertHtml(html: string): void {
  const ed = editor.value
  if (!ed)
    return
  const ok = ed.isFocused
    ? ed.chain().focus().insertContent(html).run()
    : ed.chain().focus('end').insertContent(html).run()
  if (!ok)
    ed.chain().insertContentAt(ed.state.doc.content.size, html).run()
}

function insertImage(url: string, alt = '企业图库插图'): void {
  const ed = editor.value
  if (!ed)
    return
  const ok = ed.isFocused
    ? ed.chain().focus().setImage({ src: url, alt }).run()
    : ed.chain().focus('end').setImage({ src: url, alt }).run()
  if (!ok)
    ed.chain().insertContentAt(ed.state.doc.content.size, { type: 'image', attrs: { src: url, alt } }).run()
}

function replaceSelection(text: string): void {
  const ed = editor.value
  if (!ed)
    return
  ed.chain().focus().deleteSelection().insertContent(text).run()
}

defineExpose({ getJson, insertHtml, insertImage, replaceSelection })
</script>

<style scoped>
.tiptap-shell {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--n1-card-border);
  border-radius: var(--n1-radius);
  background: var(--n1-card-bg);
  overflow: hidden;
  transition: border-color 0.18s ease;
}

.tiptap-shell:focus-within {
  border-color: var(--n1-color-primary-border-subtle);
}

.tiptap-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding: 9px 12px;
  border-bottom: 1px solid var(--n1-divider);
  background: var(--n1-surface-subtle);
}

.toolbar-group {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.ai-edit-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--n1-color-primary);
}

.tiptap-content-area {
  min-height: 460px;
  max-height: 580px;
  overflow-y: auto;
  padding: 18px 20px;
  color: var(--n1-text-1);
}

.tiptap-content-area :deep(.ProseMirror) {
  outline: none;
  min-height: 420px;
  line-height: 1.8;
  font-size: 14px;
}

.tiptap-content-area :deep(h1),
.tiptap-content-area :deep(h2),
.tiptap-content-area :deep(h3) {
  color: var(--n1-text-1);
  line-height: 1.4;
  margin: 1em 0 0.5em;
}

.tiptap-content-area :deep(table) {
  border-collapse: collapse;
  width: 100%;
  margin: 12px 0;
}

.tiptap-content-area :deep(th) {
  background: var(--n1-table-header-bg);
  font-weight: 600;
}

.tiptap-content-area :deep(th),
.tiptap-content-area :deep(td) {
  border: 1px solid var(--n1-border);
  padding: 7px 10px;
}

.tiptap-content-area :deep(img) {
  max-width: 100%;
  border-radius: var(--n1-radius-small);
}

.tiptap-statusbar {
  padding: 7px 14px;
  border-top: 1px solid var(--n1-divider);
  background: var(--n1-surface-subtle);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--n1-text-3);
  text-align: right;
}
</style>

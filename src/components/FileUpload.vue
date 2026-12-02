<template>
  <div
    class="file-upload"
    :class="{ 'compact': compact, 'dragover': isDragover }"
    @dragover.prevent="isDragover = true"
    @dragleave.prevent="isDragover = false"
    @drop.prevent="handleDrop"
  >
    <input ref="fileInput" type="file" accept=".xlsx,.xls" @change="handleFileSelect" hidden />
    <button
      type="button"
      :class="compact ? ['import-btn', 'side-action'] : ['upload-area', { 'dark': isDarkMode }]"
      :title="compact ? '导入 Excel' : undefined"
      :aria-label="compact ? '导入 Excel' : undefined"
      @click="fileInput.click()"
    >
      <span v-if="compact" class="action-icon" aria-hidden="true">📁</span>
      <span :class="compact ? 'action-label' : 'upload-text'">导入 Excel</span>
      <span v-if="!compact" class="upload-hint">点击选择或拖拽 .xlsx / .xls 文件到此处</span>
    </button>
  </div>
</template>

<script setup>
import { ref } from 'vue'

const props = defineProps({
  isDarkMode: Boolean,
  // 顶栏只显示导入按钮，空状态入口额外显示拖拽说明。
  compact: Boolean
})

const emit = defineEmits(['file-uploaded'])

const isDragover = ref(false)
const fileInput = ref(null)

const handleFileSelect = (event) => {
  const file = event.target.files[0]
  if (file) {
    emit('file-uploaded', file)
    // 清空input的value，确保下次选择同一文件时也能触发change事件
    if (fileInput.value) {
      fileInput.value.value = ''
    }
  }
}

const handleDrop = (event) => {
  isDragover.value = false
  const file = event.dataTransfer.files[0]
  if (file && (file.name.endsWith('.xlsx') || file.name.endsWith('.xls'))) {
    emit('file-uploaded', file)
    // 清空input的value
    if (fileInput.value) {
      fileInput.value.value = ''
    }
  } else {
    alert('请上传Excel文件（.xlsx 或 .xls）')
  }
}
</script>

<style scoped>
.file-upload:not(.compact) {
  margin-top: 1rem;
}

.upload-area {
  display: grid;
  gap: 0.25rem;
  width: 100%;
  border: 1px dashed var(--border-color);
  border-radius: 8px;
  padding: 1rem;
  font: inherit;
  text-align: center;
  cursor: pointer;
  color: var(--text-color);
  background: var(--card-bg);
}

.upload-area:hover,
.dragover .upload-area {
  border-color: #4a90e2;
  background: var(--hover-bg);
}

.upload-area .upload-text {
  font-weight: 600;
}

.upload-hint {
  font-size: 0.85rem;
  color: #666;
}

.dark .upload-hint {
  color: #aaa;
}
</style>


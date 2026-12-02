<template>
  <div v-if="visible" class="export-modal-overlay" @click="emit('close')">
    <div class="export-modal" :class="{ dark: isDarkMode }" @click.stop>
      <div class="export-modal-header">
        <h3>导出打卡记录</h3>
        <button class="close-btn" @click="emit('close')">×</button>
      </div>
      <div class="export-modal-body">
        <p class="hint">选择导出范围（含首尾两天），文件名和概况页都会带上该范围。</p>

        <div class="range-row">
          <label>
            开始日期
            <input
              v-model="startDate"
              type="date"
              :min="minDate"
              :max="maxDate"
              :class="{ dark: isDarkMode }"
              @change="error = ''"
            />
          </label>
          <label>
            结束日期
            <input
              v-model="endDate"
              type="date"
              :min="minDate"
              :max="maxDate"
              :class="{ dark: isDarkMode }"
              @change="error = ''"
            />
          </label>
        </div>

        <div class="preset-row">
          <button class="preset-btn" :class="{ dark: isDarkMode }" @click="applyPreset('all')">全部</button>
          <button class="preset-btn" :class="{ dark: isDarkMode }" @click="applyPreset('thisMonth')">本月</button>
          <button class="preset-btn" :class="{ dark: isDarkMode }" @click="applyPreset('lastMonth')">上月</button>
        </div>

        <p v-if="error" class="error">{{ error }}</p>
        <p v-else class="count">
          将导出 {{ rangeCount }} 天记录<template v-if="rangeCount">（{{ startDate }} 至 {{ endDate }}）</template>
        </p>

        <div class="export-modal-actions">
          <button class="btn-secondary" :class="{ dark: isDarkMode }" @click="emit('close')">取消</button>
          <button class="btn-primary" :class="{ dark: isDarkMode }" :disabled="rangeCount === 0" @click="confirm">
            导出
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue'

const props = defineProps({
  visible: Boolean,
  isDarkMode: Boolean,
  /** 可导出日期列表（YYYY-MM-DD，升序） */
  availableDates: {
    type: Array,
    default: () => []
  }
})

const emit = defineEmits(['close', 'confirm'])

const startDate = ref('')
const endDate = ref('')
const error = ref('')

const minDate = computed(() => props.availableDates[0] || '')
const maxDate = computed(() => props.availableDates[props.availableDates.length - 1] || '')

// 打开弹窗时默认选中全部数据范围
watch(() => props.visible, (visible) => {
  if (visible) {
    startDate.value = minDate.value
    endDate.value = maxDate.value
    error.value = ''
  }
})

// 范围内实际有记录的天数，为 0 时禁止导出
const rangeCount = computed(() => {
  if (!startDate.value || !endDate.value || startDate.value > endDate.value) {
    return 0
  }
  return props.availableDates.filter((date) => date >= startDate.value && date <= endDate.value).length
})

/**
 * 格式化本地日期为 YYYY-MM-DD。
 * 不使用 toISOString()，避免时区偏移导致日期退一天。
 */
const formatISO = (date) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

// 本月 / 上月的首尾日期
const getMonthRange = (monthOffset) => {
  const now = new Date()
  const firstDay = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1)
  const lastDay = new Date(now.getFullYear(), now.getMonth() + monthOffset + 1, 0)
  return [formatISO(firstDay), formatISO(lastDay)]
}

const applyPreset = (preset) => {
  error.value = ''
  if (preset === 'all') {
    startDate.value = minDate.value
    endDate.value = maxDate.value
    return
  }

  const [monthStart, monthEnd] = getMonthRange(preset === 'thisMonth' ? 0 : -1)
  // 所选月份完全不在数据范围内时给出提示，避免悄悄导出全部或空数据
  if (monthEnd < minDate.value || monthStart > maxDate.value) {
    error.value = '所选月份没有打卡记录'
    return
  }
  startDate.value = monthStart < minDate.value ? minDate.value : monthStart
  endDate.value = monthEnd > maxDate.value ? maxDate.value : monthEnd
}

const confirm = () => {
  if (!startDate.value || !endDate.value) {
    error.value = '请选择开始日期和结束日期'
    return
  }
  if (startDate.value > endDate.value) {
    error.value = '开始日期不能晚于结束日期'
    return
  }
  if (rangeCount.value === 0) {
    error.value = '所选范围内没有打卡记录'
    return
  }
  emit('confirm', { startDate: startDate.value, endDate: endDate.value })
}
</script>

<style scoped>
.export-modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}

.export-modal {
  background: white;
  border-radius: 12px;
  width: 90%;
  max-width: 460px;
  max-height: 80vh;
  overflow: auto;
}

.export-modal.dark {
  background: #2a2a2a;
  color: #e0e0e0;
}

.export-modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1.5rem;
  border-bottom: 1px solid #e0e0e0;
}

.export-modal.dark .export-modal-header {
  border-bottom-color: #444;
}

.export-modal-header h3 {
  margin: 0;
}

.close-btn {
  background: none;
  border: none;
  font-size: 2rem;
  line-height: 1;
  color: #666;
  cursor: pointer;
}

.export-modal.dark .close-btn {
  color: #aaa;
}

.export-modal-body {
  padding: 1.5rem;
}

.hint {
  margin: 0 0 1rem;
  color: #666;
  font-size: 0.9rem;
}

.export-modal.dark .hint {
  color: #aaa;
}

.range-row {
  display: flex;
  gap: 1rem;
  flex-wrap: wrap;
}

.range-row label {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  font-size: 0.9rem;
  color: #555;
}

.export-modal.dark .range-row label {
  color: #ccc;
}

.range-row input {
  padding: 0.5rem;
  border: 1px solid #ccc;
  border-radius: 6px;
  font-size: 0.9rem;
}

.range-row input.dark {
  background: #1e1e1e;
  border-color: #555;
  color: #e0e0e0;
}

.preset-row {
  display: flex;
  gap: 0.5rem;
  margin-top: 1rem;
}

.preset-btn {
  padding: 0.4rem 0.9rem;
  border: 1px solid #ccc;
  border-radius: 6px;
  background: #f5f5f5;
  color: #333;
  cursor: pointer;
  font-size: 0.85rem;
}

.preset-btn.dark {
  background: #333;
  border-color: #555;
  color: #ddd;
}

.preset-btn:hover {
  border-color: #4a90e2;
}

.count {
  margin: 1rem 0 0;
  color: #4a90e2;
  font-size: 0.9rem;
}

.error {
  margin: 1rem 0 0;
  color: #ff6b6b;
  font-size: 0.9rem;
}

.export-modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.75rem;
  margin-top: 1.5rem;
}

.btn-primary,
.btn-secondary {
  padding: 0.5rem 1.25rem;
  border-radius: 6px;
  font-size: 0.9rem;
  cursor: pointer;
  border: 1px solid transparent;
}

.btn-primary {
  background: #4a90e2;
  color: white;
}

.btn-primary:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-secondary {
  background: transparent;
  border-color: #ccc;
  color: #333;
}

.btn-secondary.dark {
  border-color: #555;
  color: #ddd;
}
</style>

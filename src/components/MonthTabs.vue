<template>
  <nav class="month-tabs" aria-label="选择统计月份">
    <div ref="tabsContainer" class="tabs-container">
      <button
        v-for="monthItem in visibleMonths"
        :key="`${monthItem.year}-${monthItem.month}`"
        class="tab-button"
        :class="{ 
          'active': isActive(monthItem),
          'dark': isDarkMode
        }"
        :aria-current="isActive(monthItem) ? 'true' : undefined"
        @click="$emit('month-change', monthItem)"
      >
        {{ formatMonthName(monthItem.year, monthItem.month) }}
      </button>
    </div>
  </nav>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { formatMonthName } from '../utils/monthDetector.js'

const props = defineProps({
  months: Array,
  activeMonth: Object,
  isDarkMode: Boolean
})

defineEmits(['month-change'])

const isActive = (monthItem) => {
  return props.activeMonth && 
         props.activeMonth.year === monthItem.year && 
         props.activeMonth.month === monthItem.month
}

// 通过日历箭头切到未导入的月份时，月份栏也显示并选中该月。
const visibleMonths = computed(() => {
  if (!props.activeMonth || props.months.some(isActive)) return props.months
  return [...props.months, props.activeMonth].sort((a, b) => a.year - b.year || a.month - b.month)
})

const tabsContainer = ref(null)

// 月份较多时只滚动标签栏，让选中项可见并保留页面滚动位置。
watch([tabsContainer, visibleMonths, () => props.activeMonth], ([container]) => {
  const currentTab = container?.querySelector('[aria-current="true"]')
  if (!currentTab) return

  const tab = currentTab.getBoundingClientRect()
  const area = container.getBoundingClientRect()
  if (tab.left < area.left) container.scrollLeft += tab.left - area.left
  if (tab.right > area.right) container.scrollLeft += tab.right - area.right
}, { flush: 'post' })
</script>

<style scoped>
.month-tabs {
  position: sticky;
  top: 0;
  z-index: 5;
  margin-bottom: 1rem;
  background: var(--bg-color);
}

.tabs-container {
  display: flex;
  gap: 0.5rem;
  overflow-x: auto;
  border-bottom: 2px solid var(--border-color);
  padding: 0.25rem 0.25rem 0.5rem;
}

.tab-button {
  flex: none;
  padding: 0.5rem 0.7rem;
  border: none;
  background: transparent;
  color: #666;
  font-size: 0.88rem;
  cursor: pointer;
  border-radius: 6px 6px 0 0;
  transition: all 0.2s;
  position: relative;
  font-weight: 500;
}

.tab-button:hover {
  background: #f5f5f5;
  color: #333;
}

.tab-button.dark {
  color: #aaa;
}

.tab-button.dark:hover {
  background: #333;
  color: #e0e0e0;
}

.tab-button.active {
  color: #4a90e2;
  background: #f0f7ff;
  font-weight: 600;
}

.tab-button.active.dark {
  color: #6a9bd8;
  background: #1a2332;
}

.tab-button.active::after {
  content: '';
  position: absolute;
  bottom: -2px;
  left: 0;
  right: 0;
  height: 2px;
  background: #4a90e2;
}

.tab-button.active.dark::after {
  background: #6a9bd8;
}

@media (max-width: 768px) {
  .tab-button {
    font-size: 0.9rem;
  }
}
</style>


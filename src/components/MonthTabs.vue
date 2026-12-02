<template>
  <nav class="month-tabs" aria-label="选择统计年月">
    <div class="year-tabs-container" aria-label="选择年份">
      <button
        v-for="year in visibleYears"
        :key="year"
        class="year-tab"
        :class="{
          'active': isActiveYear(year),
          'dark': isDarkMode
        }"
        :aria-current="isActiveYear(year) ? 'true' : undefined"
        @click="selectYear(year)"
      >
        {{ year }}年
      </button>
    </div>
    <div ref="tabsContainer" class="tabs-container" aria-label="选择月份">
      <button
        v-for="monthItem in visibleMonths"
        :key="`${monthItem.year}-${monthItem.month}`"
        class="tab-button"
        :class="{
          'active': isActive(monthItem),
          'dark': isDarkMode
        }"
        :aria-current="isActive(monthItem) ? 'true' : undefined"
        @click="selectMonth(monthItem)"
      >
        {{ monthItem.month }}月
      </button>
    </div>
  </nav>
</template>

<script setup>
import { computed, ref, watch } from 'vue'

const props = defineProps({
  months: Array,
  activeMonth: Object,
  isDarkMode: Boolean
})

const emit = defineEmits(['month-change'])

const isActive = (monthItem) => {
  return props.activeMonth &&
         props.activeMonth.year === monthItem.year &&
         props.activeMonth.month === monthItem.month
}

const isActiveYear = (year) => props.activeMonth?.year === year

// 有数据的月份，按年月升序；年份与月份标签都只从这里派生。
const sortedMonths = computed(() => {
  return [...(props.months || [])].sort((a, b) => a.year - b.year || a.month - b.month)
})

// 当前年份以选中的月份为准；没有选中月份时回退到最近一个有数据的年份。
const activeYear = computed(() => {
  if (props.activeMonth) return props.activeMonth.year
  return sortedMonths.value.length ? sortedMonths.value[sortedMonths.value.length - 1].year : null
})

// 年份只显示有数据的年份；日历可切到无数据月份，此时保留其年份以显示当前位置。
const visibleYears = computed(() => {
  const years = [...new Set(sortedMonths.value.map((m) => m.year))]
  if (activeYear.value !== null && !years.includes(activeYear.value)) {
    years.push(activeYear.value)
  }
  return years.sort((a, b) => a - b)
})

// 月份只显示当前年份下有数据的月份；同样保留日历切入的无数据月份。
const visibleMonths = computed(() => {
  if (activeYear.value === null) return []

  const months = sortedMonths.value
    .filter((m) => m.year === activeYear.value)
    .map((m) => m.month)

  if (props.activeMonth?.year === activeYear.value && !months.includes(props.activeMonth.month)) {
    months.push(props.activeMonth.month)
  }

  return [...new Set(months)]
    .sort((a, b) => a - b)
    .map((month) => ({ year: activeYear.value, month }))
})

// 切换年份时优先停留相同月份；该年没有这个月则取其后最近的月份，再否则取最后一个月。
const selectYear = (year) => {
  if (year === activeYear.value) return

  const months = sortedMonths.value
    .filter((m) => m.year === year)
    .map((m) => m.month)
  if (!months.length) return

  const currentMonth = props.activeMonth?.month
  const targetMonth = months.includes(currentMonth)
    ? currentMonth
    : months.find((month) => month > currentMonth) ?? months[months.length - 1]

  emit('month-change', { year, month: targetMonth })
}

const selectMonth = (monthItem) => {
  emit('month-change', monthItem)
}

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

/* 第一行只放年份，第二行放该年份下有数据的月份。 */
.year-tabs-container {
  display: flex;
  gap: 0.4rem;
  overflow-x: auto;
  padding: 0.25rem 0.25rem 0.15rem;
}

.tabs-container {
  --month-tab-gap: 0.5rem;
  display: flex;
  gap: var(--month-tab-gap);
  overflow-x: auto;
  border-bottom: 2px solid var(--border-color);
  padding: 0.25rem 0.25rem 0.5rem;
}

.year-tab {
  flex: none;
  min-width: 6.5rem;
  padding: 0.5rem 1rem;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: #666;
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
}

.year-tab:hover {
  background: #f5f5f5;
  color: #333;
}

.year-tab.dark {
  color: #aaa;
}

.year-tab.dark:hover {
  background: #333;
  color: #e0e0e0;
}

.year-tab.active {
  color: #4a90e2;
  background: #f0f7ff;
}

.year-tab.active.dark {
  color: #6a9bd8;
  background: #1a2332;
}

.tab-button {
  /* 有 12 个月时等分整行，窄屏保留最小点击宽度并支持横向滚动。 */
  flex: 0 0 max(3.25rem, calc((100% - 11 * var(--month-tab-gap)) / 12));
  min-height: 2.75rem;
  padding: 0.5rem 0.25rem;
  border: none;
  background: transparent;
  color: #666;
  font-size: 1rem;
  white-space: nowrap;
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

  .year-tab {
    font-size: 0.85rem;
  }
}
</style>

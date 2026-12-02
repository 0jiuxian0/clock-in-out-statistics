<template>
  <div class="statistics">
    <!-- 日历视图 -->
    <div class="calendars-container">
      <div class="calendar-section" :class="{ 'dark': isDarkMode }">
        <h3 class="calendar-section-title">工作日设置</h3>
        <CalendarView
          :year="activeMonthYear"
          :month="activeMonthMonth"
          mode="workday"
          :custom-config="customConfig"
          :is-dark-mode="isDarkMode"
          @date-click="handleWorkdayDateClick"
          @month-change="handleCalendarMonthChange"
        />
        <p class="calendar-section-hint">{{ annualCalendarHint }}</p>
        <p class="calendar-section-hint">点击日期循环切换：工作日（绿）→ 非工作日（灰）→ 已排除（红）</p>
      </div>

      <div class="calendar-section" :class="{ 'dark': isDarkMode }">
        <h3 class="calendar-section-title">打卡记录设置</h3>
        <CalendarView
          :year="activeMonthYear"
          :month="activeMonthMonth"
          mode="clock"
          :custom-config="customConfig"
          :processed-records="processedRecords"
          :is-dark-mode="isDarkMode"
          @date-click="handleClockDateClick"
          @date-contextmenu="handleClockDateContextMenu"
          @month-change="handleCalendarMonthChange"
        />
        <p class="calendar-section-hint">点击日期添加/排除打卡记录，右键删除当天记录（蓝色=导入记录且未达有效门槛，⭐虚线边框=自定义记录，灰色=无记录，橙色边框=值班周，红色边框=工作日已排除不计时长，红色深浅=值班时长热力图）。「加班晚到」按 Excel 假勤申请逐日记录，只在月合计扣减，不改变当天毛时长。</p>
      </div>
    </div>

    <!-- 值班周设置 -->
    <div class="duty-week-section" :class="{ 'dark': isDarkMode }">
      <h3 class="calendar-section-title">值班周设置</h3>
      <p class="calendar-section-hint">
        默认有效门槛为 {{ dutyRules.thresholdNormal }}；勾选售后值班周后，该周有效门槛为 {{ dutyRules.thresholdDutyWeek }}。达标后值班时长均自 {{ dutyRules.overtimeStart }} 起算，以 {{ dutyRules.roundUnit }} 小时为单位。
      </p>
      <div class="duty-week-list">
        <label
          v-for="week in weeksInView"
          :key="week.start"
          class="duty-week-item"
          :class="{ 'dark': isDarkMode, 'selected': isWeekSelected(week.start) }"
        >
          <input
            type="checkbox"
            :checked="isWeekSelected(week.start)"
            @change="toggleDutyWeek(week.start)"
          />
          <span class="duty-week-label">{{ week.label }}</span>
        </label>
      </div>
    </div>

    <!-- 月统计与补贴使用同一选中月份，空状态导入入口放在概览标题下方 -->
    <section class="month-overview">
      <div class="section-header">
        <h2>{{ monthName || '统计信息' }}</h2>
      </div>
      <slot name="import-guide" />
      <div class="overview-grid">
        <div>
          <div class="stats-grid">
            <div class="stat-card" :class="{ 'dark': isDarkMode }">
              <div class="stat-label">总工作日数</div>
              <div class="stat-value">{{ statistics.totalWorkdays }} 天</div>
            </div>

            <div class="stat-card" :class="{ 'dark': isDarkMode }">
              <div class="stat-label">已过去工作日</div>
              <div class="stat-value">{{ statistics.pastWorkdays }} 天</div>
            </div>

            <div class="stat-card" :class="{ 'dark': isDarkMode }">
              <div class="stat-label">实际上班天数</div>
              <div class="stat-value highlight">{{ statistics.actualWorkedDays }} 天</div>
              <div class="stat-hint">（有打卡记录的天数）</div>
            </div>

            <div class="stat-card" :class="{ 'dark': isDarkMode }">
              <div class="stat-label">{{ monthName ? '剩余工作日' : '本月剩余工作日' }}</div>
              <div class="stat-value">{{ statistics.remainingWorkdays }} 天</div>
            </div>

            <div class="stat-card" :class="{ 'dark': isDarkMode }">
              <div class="stat-label">{{ monthName ? '已加班时长' : '本月已加班时长' }}</div>
              <div class="stat-value highlight">{{ netOvertime.toFixed(1) }} 小时</div>
              <div v-if="lateArrivalHours > 0" class="stat-hint">
                毛值 {{ statistics.totalOvertime.toFixed(1) }} 小时，晚到扣减 {{ lateArrivalHours.toFixed(1) }} 小时
              </div>
            </div>

            <div class="stat-card" :class="{ 'dark': isDarkMode }">
              <div class="stat-label">距离{{ dutyRules.subsidyMinHours }}小时还差</div>
              <div class="stat-value" :class="{ 'warning': statistics.remainingHours > 0 }">
                {{ statistics.remainingHours.toFixed(1) }} 小时
              </div>
            </div>

            <div class="stat-card" :class="{ 'dark': isDarkMode }">
              <div class="stat-label">平均每天需加班</div>
              <div class="stat-value" :class="{ 'warning': statistics.avgHoursPerDay > 0 }">
                {{ statistics.avgHoursPerDay.toFixed(2) }} 小时/天
              </div>
            </div>
          </div>
        </div>
        <slot name="subsidy" />
      </div>
    </section>

    <!-- 值班规则配置 -->
    <RuleSettings
      :custom-config="customConfig"
      :is-dark-mode="isDarkMode"
      @update-custom-config="(config) => emit('update-custom-config', config)"
    />

    <!-- 打卡记录输入模态框 -->
    <div v-if="showClockInputModal" class="modal-overlay" @click="closeClockInputModal">
      <div class="modal-content" :class="{ 'dark': isDarkMode }" @click.stop>
        <div class="modal-header">
          <h3>设置打卡记录</h3>
          <button class="close-btn" @click="closeClockInputModal">×</button>
        </div>
        <div class="modal-body">
          <p class="hint">日期: {{ clockInputDate }}</p>
          <div class="clock-input-group">
            <label>上班时间（非工作日必填）：</label>
            <input
              type="time"
              v-model="clockInputClockIn"
              class="time-input"
              :class="{ 'dark': isDarkMode }"
            />
          </div>
          <div class="clock-input-group">
            <label>下班时间（可选）：</label>
            <input
              type="time"
              v-model="clockInputClockOut"
              class="time-input"
              :class="{ 'dark': isDarkMode }"
              placeholder="如：20:30"
            />
            <label class="next-day-toggle" :class="{ 'dark': isDarkMode }">
              <input
                type="checkbox"
                v-model="clockInputNextDay"
                :disabled="!clockInputClockOut"
              />
              次日下班（跨天）
            </label>
            <p class="hint-small">留空下班时间则仅排除此日打卡记录，不计算值班时长</p>
          </div>
          <div class="modal-actions">
            <button 
              class="btn-secondary"
              :class="{ 'dark': isDarkMode }"
              @click="closeClockInputModal"
            >
              取消
            </button>
            <button 
              class="btn-primary"
              :class="{ 'dark': isDarkMode }"
              @click="confirmClockInput"
            >
              确定
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import CalendarView from './CalendarView.vue'
import RuleSettings from './RuleSettings.vue'
import { getWeeksInMonth } from '../utils/weekUtils.js'
import { getDutyRules } from '../utils/dutyRules.js'
import { getAnnualCalendarStatus } from '../utils/holidays.js'
import { getWorkdayState, getNextWorkdayState, applyWorkdayState } from '../utils/workdayCalculator.js'

const props = defineProps({
  statistics: Object,
  monthName: String,
  customConfig: Object,
  processedRecords: Array,
  activeMonth: Object,
  isDarkMode: Boolean
})

const emit = defineEmits(['update-custom-config', 'delete-records', 'month-change'])

// 打卡记录输入模态框
const showClockInputModal = ref(false)
const clockInputDate = ref('')
const clockInputClockIn = ref('')
const clockInputClockOut = ref('')
// 下班时间是否属于次日（跨天），保存时还原为“次日HH:MM”
const clockInputNextDay = ref(false)

const dutyRules = computed(() => getDutyRules(props.customConfig))

// 月合计展示净时长（已扣加班晚到）；兼容旧缓存缺少 netOvertime 的情况
const lateArrivalHours = computed(() => Number(props.statistics?.lateArrivalHours) || 0)
const netOvertime = computed(() => {
  const value = props.statistics?.netOvertime
  return typeof value === 'number' ? value : (Number(props.statistics?.totalOvertime) || 0)
})

// 日历显示的月份（从activeMonth获取，如果没有则使用当前月份）
const activeMonthYear = computed(() => {
  if (props.activeMonth) {
    return props.activeMonth.year
  }
  const today = new Date()
  return today.getFullYear()
})

const activeMonthMonth = computed(() => {
  if (props.activeMonth) {
    return props.activeMonth.month
  }
  const today = new Date()
  return today.getMonth() + 1
})

// 年份未覆盖或获取失败时，明确告诉用户统计暂按普通周历计算。
const annualCalendarHint = computed(() => {
  const year = activeMonthYear.value
  const status = getAnnualCalendarStatus(year)
  if (status === 'ready') return `已应用 ${year} 年官方放假和补班安排，手动设置优先。`
  if (status === 'loading') return `正在加载 ${year} 年官方日历，暂不可修改工作日设置。`
  return `未获取到 ${year} 年官方日历，暂按周一至周五为工作日，仍可手动调整。`
})

const weeksInView = computed(() => {
  return getWeeksInMonth(activeMonthYear.value, activeMonthMonth.value)
})

const isWeekSelected = (weekStart) => {
  return (props.customConfig?.dutyWeekStarts || []).includes(weekStart)
}

const getClockRecordForDate = (date) => {
  const customRecord = (props.customConfig?.customClockRecords || []).find((r) => r.date === date)
  if (customRecord) {
    return {
      clockIn: customRecord.clockIn || '',
      clockOut: customRecord.clockOut || customRecord.time || ''
    }
  }

  const processedRecord = (props.processedRecords || []).find((r) => r.date === date)
  if (processedRecord) {
    return {
      clockIn: processedRecord.clockIn || '',
      clockOut: processedRecord.clockOut || processedRecord.clockTime || ''
    }
  }

  return { clockIn: '', clockOut: '' }
}

const openClockInputModal = (date) => {
  const record = getClockRecordForDate(date)
  const clockOut = record.clockOut || ''
  const isNextDay = clockOut.startsWith('次日')
  clockInputDate.value = date
  clockInputClockIn.value = record.clockIn
  // time 输入框只接受 HH:MM，跨天信息用复选框单独保存
  clockInputClockOut.value = isNextDay ? clockOut.replace(/^次日\s*/, '') : clockOut
  clockInputNextDay.value = isNextDay
  showClockInputModal.value = true
}

const toggleDutyWeek = (weekStart) => {
  const dutyWeekStarts = props.customConfig?.dutyWeekStarts || []
  const updatedStarts = dutyWeekStarts.includes(weekStart)
    ? dutyWeekStarts.filter((start) => start !== weekStart)
    : [...dutyWeekStarts, weekStart]

  emit('update-custom-config', {
    ...props.customConfig,
    dutyWeekStarts: updatedStarts.sort()
  })
}

// 工作日设置
const newCustomWorkday = ref('')
const newExcludedWorkday = ref('')

// 打卡记录设置
const newExcludedClockRecord = ref('')
const newCustomRecord = reactive({ date: '', time: '' })

// 工作日操作（互斥处理：同一天不能既添加又排除）
const addCustomWorkday = () => {
  if (newCustomWorkday.value) {
    const date = newCustomWorkday.value
    const updated = {
      ...props.customConfig,
      customWorkdays: [...(props.customConfig.customWorkdays || []).filter(d => d !== date), date],
      excludedWorkdays: (props.customConfig.excludedWorkdays || []).filter(d => d !== date) // 从排除列表中移除
    }
    emit('update-custom-config', updated)
    newCustomWorkday.value = ''
  }
}

const removeCustomWorkday = (date) => {
  const updated = {
    ...props.customConfig,
    customWorkdays: (props.customConfig.customWorkdays || []).filter(d => d !== date)
  }
  emit('update-custom-config', updated)
}

const addExcludedWorkday = () => {
  if (newExcludedWorkday.value) {
    const date = newExcludedWorkday.value
    const updated = {
      ...props.customConfig,
      excludedWorkdays: [...(props.customConfig.excludedWorkdays || []).filter(d => d !== date), date],
      customWorkdays: (props.customConfig.customWorkdays || []).filter(d => d !== date) // 从添加列表中移除
    }
    emit('update-custom-config', updated)
    newExcludedWorkday.value = ''
  }
}

const removeExcludedWorkday = (date) => {
  const updated = {
    ...props.customConfig,
    excludedWorkdays: (props.customConfig.excludedWorkdays || []).filter(d => d !== date)
  }
  emit('update-custom-config', updated)
}

// 打卡记录操作
const addExcludedClockRecord = () => {
  if (newExcludedClockRecord.value) {
    const updated = {
      ...props.customConfig,
      excludedClockRecords: [...(props.customConfig.excludedClockRecords || []), newExcludedClockRecord.value]
    }
    emit('update-custom-config', updated)
    newExcludedClockRecord.value = ''
  }
}

const removeExcludedClockRecord = (date) => {
  const updated = {
    ...props.customConfig,
    excludedClockRecords: (props.customConfig.excludedClockRecords || []).filter(d => d !== date)
  }
  emit('update-custom-config', updated)
}

const addCustomClockRecord = () => {
  if (newCustomRecord.date) {
    const updated = {
      ...props.customConfig,
      customClockRecords: [
        ...(props.customConfig.customClockRecords || []).filter(r => r.date !== newCustomRecord.date),
        { date: newCustomRecord.date, time: newCustomRecord.time || '' }
      ]
    }
    emit('update-custom-config', updated)
    newCustomRecord.date = ''
    newCustomRecord.time = ''
  }
}

const removeCustomClockRecord = (date) => {
  const updated = {
    ...props.customConfig,
    customClockRecords: (props.customConfig.customClockRecords || []).filter(r => r.date !== date)
  }
  emit('update-custom-config', updated)
}

// 处理工作日日历点击：等待官方默认值后，再按工作日 → 非工作日 → 已排除循环。
const handleWorkdayDateClick = ({ date }) => {
  if (getAnnualCalendarStatus(activeMonthYear.value) === 'loading') return
  const currentState = getWorkdayState(date, props.customConfig)
  const nextState = getNextWorkdayState(currentState)
  emit('update-custom-config', applyWorkdayState(date, nextState, props.customConfig))
}

// 处理打卡记录日历点击
const handleClockDateClick = ({ date }) => {
  const excludedClockRecords = props.customConfig?.excludedClockRecords || []

  if (excludedClockRecords.includes(date)) {
    emit('update-custom-config', {
      ...props.customConfig,
      excludedClockRecords: excludedClockRecords.filter((d) => d !== date)
    })
    return
  }

  openClockInputModal(date)
}

// 处理打卡记录日历右键：确认后删除当天记录（由 App 统一执行删除与统计刷新）
const handleClockDateContextMenu = ({ date }) => {
  const excluded = (props.customConfig?.excludedClockRecords || []).includes(date)
  const hasCustom = (props.customConfig?.customClockRecords || []).some((record) => record.date === date)
  const record = getClockRecordForDate(date)
  const hasRecord = excluded || hasCustom || Boolean(record.clockIn) || Boolean(record.clockOut)

  // 当天没有任何可删除的记录时不做处理
  if (!hasRecord) {
    return
  }

  if (confirm(`确定删除 ${date} 的打卡记录吗？此操作不可撤销。`)) {
    emit('delete-records', { start: date, end: date })
  }
}

// 关闭打卡记录输入模态框
const closeClockInputModal = () => {
  showClockInputModal.value = false
  clockInputDate.value = ''
  clockInputClockIn.value = ''
  clockInputClockOut.value = ''
  clockInputNextDay.value = false
}

const confirmClockInput = () => {
  const date = clockInputDate.value
  const clockIn = clockInputClockIn.value.trim()
  const rawClockOut = clockInputClockOut.value.trim()
  // 跨天记录统一保存为“次日HH:MM”，与 Excel 导入格式保持一致
  const clockOut = rawClockOut && clockInputNextDay.value ? `次日${rawClockOut}` : rawClockOut
  const excludedClockRecords = props.customConfig?.excludedClockRecords || []
  const customClockRecords = props.customConfig?.customClockRecords || []

  let updated = { ...props.customConfig }

  if (clockOut === '') {
    updated.excludedClockRecords = [...excludedClockRecords.filter((d) => d !== date), date]
    updated.customClockRecords = customClockRecords.filter((r) => r.date !== date)
  } else {
    updated.customClockRecords = [
      ...customClockRecords.filter((r) => r.date !== date),
      { date, clockIn, clockOut }
    ]
    updated.excludedClockRecords = excludedClockRecords.filter((d) => d !== date)
  }

  emit('update-custom-config', updated)
  closeClockInputModal()
}

// 处理日历月份切换
const handleCalendarMonthChange = (monthItem) => {
  emit('month-change', monthItem)
}
</script>

<style scoped>
.statistics {
  margin-bottom: 2rem;
}

.duty-week-section {
  background: var(--card-bg);
  border: 1px solid var(--border-color);
  border-radius: 8px;
  padding: 1rem;
  margin-top: 1rem;
}

.duty-week-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
}

.duty-week-item {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 0.75rem;
  border: 1px solid #e0e0e0;
  border-radius: 6px;
  cursor: pointer;
  user-select: none;
}

.duty-week-item.dark {
  border-color: #444;
}

.duty-week-item.selected {
  border-color: #ff9800;
  background: #fff8e1;
}

.duty-week-item.dark.selected {
  border-color: #ff9800;
  background: #3d2f1a;
}

.duty-week-label {
  font-size: 0.9rem;
}

.calendars-container {
  display: grid;
  /* 宽屏并排，窄于约 1000px 时自动改为单列，避免格子过窄截断时间徽章。 */
  grid-template-columns: repeat(auto-fit, minmax(25rem, 1fr));
  gap: 1.25rem;
}

.calendar-section {
  background: var(--card-bg);
  border: 1px solid var(--border-color);
  border-radius: 8px;
  padding: 1.25rem;
  min-width: 0;
}

.calendar-section-title {
  font-size: 1.2rem;
  font-weight: 600;
  margin: 0 0 0.5rem 0;
  color: var(--text-color);
}

.calendar-section-hint {
  font-size: 0.85rem;
  color: #666;
  margin: 0 0 0.75rem;
}

.calendar-section .calendar-section-hint {
  margin: 0.75rem 0 0;
}

.dark .calendar-section-hint {
  color: #aaa;
}

.month-overview {
  margin-top: 1.5rem;
}

.overview-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
  gap: 1rem;
}

.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 1.5rem;
}

.section-header h2 {
  margin: 0;
  font-size: 1.5rem;
}

.exclude-btn {
  padding: 0.5rem 1rem;
  border: 1px solid #ddd;
  border-radius: 6px;
  background: white;
  cursor: pointer;
  font-size: 0.9rem;
  transition: all 0.2s;
}

.exclude-btn:hover {
  background: #f5f5f5;
  border-color: #4a90e2;
}

.exclude-btn.dark {
  background: #2a2a2a;
  border-color: #555;
  color: #e0e0e0;
}

.exclude-btn.dark:hover {
  background: #333;
  border-color: #6a9bd8;
}

.stats-grid {
  display: grid;
  /* 月份统计卡片纵向单列排列，避免两列时数值被挤压。 */
  grid-template-columns: minmax(0, 1fr);
  gap: 0.75rem;
}

.stat-card {
  background: white;
  border: 1px solid #e0e0e0;
  border-radius: 8px;
  padding: 0.875rem;
  text-align: center;
  transition: transform 0.2s, box-shadow 0.2s;
}

.stat-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
}

.stat-card.dark {
  background: #2a2a2a;
  border-color: #444;
}

.stat-label {
  font-size: 0.9rem;
  color: #666;
  margin-bottom: 0.5rem;
}

.stat-card.dark .stat-label {
  color: #aaa;
}

.stat-value {
  font-size: 1.5rem;
  font-weight: bold;
  color: var(--text-color);
  overflow-wrap: anywhere;
}

.stat-card.dark .stat-value {
  color: #e0e0e0;
}

.stat-hint {
  font-size: 0.75rem;
  color: #999;
  margin-top: 0.25rem;
}

.stat-card.dark .stat-hint {
  color: #777;
}

.stat-value.highlight {
  color: #4a90e2;
}

.stat-value.warning {
  color: #ff6b6b;
}

/* 模态框样式 */
.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}

.modal-content {
  background: white;
  border-radius: 12px;
  padding: 0;
  max-width: 500px;
  width: 90%;
  max-height: 80vh;
  overflow: auto;
}

.modal-content.dark {
  background: #2a2a2a;
  color: #e0e0e0;
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1.5rem;
  border-bottom: 1px solid #e0e0e0;
}

.modal-content.dark .modal-header {
  border-bottom-color: #444;
}

.modal-header h3 {
  margin: 0;
}

.close-btn {
  background: none;
  border: none;
  font-size: 2rem;
  cursor: pointer;
  color: #666;
  line-height: 1;
  padding: 0;
  width: 30px;
  height: 30px;
}

.modal-content.dark .close-btn {
  color: #aaa;
}

.close-btn:hover {
  color: #333;
}

.modal-content.dark .close-btn:hover {
  color: #e0e0e0;
}

.modal-body {
  padding: 1.5rem;
}

.hint {
  color: #666;
  font-size: 0.9rem;
  margin-bottom: 1rem;
}

.modal-content.dark .hint {
  color: #aaa;
}

.config-tabs {
  display: flex;
  gap: 0.5rem;
  margin-bottom: 1.5rem;
  border-bottom: 2px solid #e0e0e0;
}

.modal-content.dark .config-tabs {
  border-bottom-color: #444;
}

.tab-btn {
  padding: 0.75rem 1.5rem;
  border: none;
  background: transparent;
  color: #666;
  font-size: 1rem;
  cursor: pointer;
  border-radius: 6px 6px 0 0;
  transition: all 0.2s;
  position: relative;
  font-weight: 500;
}

.tab-btn:hover {
  background: #f5f5f5;
  color: #333;
}

.tab-btn.dark {
  color: #aaa;
}

.tab-btn.dark:hover {
  background: #333;
  color: #e0e0e0;
}

.tab-btn.active {
  color: #4a90e2;
  background: #f0f7ff;
  font-weight: 600;
}

.tab-btn.active.dark {
  color: #6a9bd8;
  background: #1a2332;
}

.tab-btn.active::after {
  content: '';
  position: absolute;
  bottom: -2px;
  left: 0;
  right: 0;
  height: 2px;
  background: #4a90e2;
}

.tab-btn.active.dark::after {
  background: #6a9bd8;
}

.config-section {
  margin-top: 1rem;
}

.config-section h4 {
  margin: 0 0 0.5rem 0;
  font-size: 1.1rem;
  color: #333;
}

.modal-content.dark .config-section h4 {
  color: #e0e0e0;
}

.dates-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-bottom: 1.5rem;
  min-height: 40px;
}

.custom-records-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin-bottom: 1.5rem;
  min-height: 40px;
}

.custom-record-item {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 0.75rem 1rem;
  background: #f9f9f9;
  border: 1px solid #e0e0e0;
  border-radius: 6px;
  font-size: 0.95rem;
}

.custom-record-item.dark {
  background: #2a2a2a;
  border-color: #444;
  color: #e0e0e0;
}

.custom-record-item .time {
  color: #4a90e2;
  font-weight: 500;
}

.custom-record-item.dark .time {
  color: #6a9bd8;
}

.custom-record-item button {
  margin-left: auto;
  background: none;
  border: none;
  cursor: pointer;
  font-size: 1.2rem;
  color: #666;
  padding: 0;
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.custom-record-item.dark button {
  color: #aaa;
}

.custom-record-item button:hover {
  color: #ff6b6b;
}

.custom-record-input {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}

.time-input {
  flex: 1;
  padding: 0.75rem;
  border: 1px solid #ddd;
  border-radius: 6px;
  font-size: 1rem;
}

.time-input.dark {
  background: #333;
  border-color: #555;
  color: #e0e0e0;
}

.modal-content.large {
  max-width: 700px;
}

.clock-input-group {
  margin: 1.5rem 0;
}

.clock-input-group label {
  display: block;
  margin-bottom: 0.5rem;
  font-weight: 500;
  color: #333;
}

.modal-content.dark .clock-input-group label {
  color: #e0e0e0;
}

.hint-small {
  font-size: 0.85rem;
  color: #999;
  margin-top: 0.5rem;
}

/* 次日下班复选框：沿用 label 样式，但改为行内显示 */
.clock-input-group .next-day-toggle {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0.5rem 0 0;
  font-size: 0.85rem;
  font-weight: normal;
  color: #666;
}

.clock-input-group .next-day-toggle input {
  margin: 0;
}

.modal-content.dark .clock-input-group .next-day-toggle {
  color: #aaa;
}

.modal-content.dark .hint-small {
  color: #777;
}

.modal-actions {
  display: flex;
  gap: 1rem;
  justify-content: flex-end;
  margin-top: 1.5rem;
}

.btn-primary {
  padding: 0.75rem 1.5rem;
  background: #4a90e2;
  color: white;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  font-size: 1rem;
  transition: background 0.2s;
}

.btn-primary:hover {
  background: #357abd;
}

.btn-primary.dark {
  background: #5a9ee2;
}

.btn-primary.dark:hover {
  background: #4a8ed2;
}

.btn-secondary {
  padding: 0.75rem 1.5rem;
  background: #f5f5f5;
  color: #333;
  border: 1px solid #ddd;
  border-radius: 6px;
  cursor: pointer;
  font-size: 1rem;
  transition: all 0.2s;
}

.btn-secondary:hover {
  background: #e8e8e8;
  border-color: #ccc;
}

.btn-secondary.dark {
  background: #333;
  color: #e0e0e0;
  border-color: #555;
}

.btn-secondary.dark:hover {
  background: #444;
  border-color: #666;
}

.excluded-dates-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-bottom: 1.5rem;
  min-height: 40px;
}

.date-tag {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 1rem;
  background: #f0f0f0;
  border-radius: 6px;
  font-size: 0.9rem;
}

.date-tag.dark {
  background: #333;
  color: #e0e0e0;
}

.date-tag button {
  background: none;
  border: none;
  cursor: pointer;
  font-size: 1.2rem;
  color: #666;
  padding: 0;
  width: 20px;
  height: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.date-tag.dark button {
  color: #aaa;
}

.date-tag button:hover {
  color: #ff6b6b;
}

.date-input-group {
  display: flex;
  gap: 0.5rem;
}

.date-input {
  flex: 1;
  padding: 0.75rem;
  border: 1px solid #ddd;
  border-radius: 6px;
  font-size: 1rem;
}

.date-input.dark {
  background: #333;
  border-color: #555;
  color: #e0e0e0;
}

.add-btn {
  padding: 0.75rem 1.5rem;
  background: #4a90e2;
  color: white;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  font-size: 1rem;
  transition: background 0.2s;
}

.add-btn:hover:not(:disabled) {
  background: #357abd;
}

.add-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.add-btn.dark {
  background: #5a9ee2;
}

.add-btn.dark:hover:not(:disabled) {
  background: #4a8ed2;
}

@media (max-width: 768px) {
  .calendars-container,
  .overview-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .calendar-section {
    padding: 0.625rem;
  }

  /* 窄屏两列统计卡片变窄，收小数值字号避免“小时/天”断行。 */
  .stat-value {
    font-size: 1.15rem;
  }

  /* 值班周标签在窄屏改为两列，避免周次文字被压缩换行。 */
  .duty-week-item {
    flex: 1 1 calc(50% - 0.5rem);
  }
}
</style>


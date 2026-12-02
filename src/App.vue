<template>
  <div :class="['app', { 'dark-mode': isDarkMode }]">
    <nav class="side-bar" :class="{ 'peeking': isSideBarPeeking }" aria-label="页面操作">
      <div class="side-bar-actions">
        <FileUpload compact :is-dark-mode="isDarkMode" @file-uploaded="handleFileUploaded" />
        <button
          class="side-action export-btn"
          @click="openExportDialog"
          aria-label="导出打卡记录"
          title="导出打卡记录为Excel"
          :disabled="exportableDates.length === 0"
        >
          <span class="action-icon" aria-hidden="true">📥</span>
          <span class="action-label">导出记录</span>
        </button>
        <button
          id="export-image-btn"
          class="side-action export-btn"
          @click="exportImage"
          aria-label="导出页面图片"
          :title="hasAnyRecords ? '将当前页面导出为图片' : '请先上传或录入打卡记录'"
          :disabled="isExporting || !hasAnyRecords"
        >
          <span class="action-icon" aria-hidden="true">📷</span>
          <span class="action-label">{{ isExporting ? '生成中…' : '导出图片' }}</span>
        </button>
        <button
          class="side-action delete-records-btn"
          @click="openDeleteModal"
          aria-label="删除打卡记录"
          title="按日期范围删除打卡记录"
        >
          <span class="action-icon" aria-hidden="true">🗑️</span>
          <span class="action-label">删除记录</span>
        </button>
      </div>
      <div class="side-bar-footer">
        <button
          class="side-action theme-toggle"
          @click="toggleTheme"
          :aria-label="isDarkMode ? '切换到浅色模式' : '切换到深色模式'"
          :title="isDarkMode ? '切换到浅色模式' : '切换到深色模式'"
        >
          <span class="action-icon" aria-hidden="true">{{ isDarkMode ? '☀️' : '🌙' }}</span>
          <span class="action-label">{{ isDarkMode ? '浅色模式' : '深色模式' }}</span>
        </button>
      </div>
    </nav>

    <main class="main-content">
      <h1 class="mobile-title">打卡统计计算器</h1>
      <div v-if="activeMonth" class="statistics-container">
        <MonthTabs
          :months="monthsData && monthsData.length > 0 
            ? monthsData.map(m => ({ year: m.year, month: m.month }))
            : [{ year: activeMonth.year, month: activeMonth.month }]"
          :active-month="activeMonth"
          @month-change="handleMonthChange"
          :isDarkMode="isDarkMode"
        />

        <div v-if="currentMonthStats && activeMonth">
          <Statistics 
            :statistics="currentMonthStats"
            :month-name="formatMonthName(activeMonth.year, activeMonth.month)"
            :custom-config="customConfig"
            :processed-records="processedRecords"
            :active-month="activeMonth"
            @update-custom-config="updateCustomConfig"
            @delete-records="handleDeleteRecordsRequest"
            @month-change="handleMonthChange"
            :isDarkMode="isDarkMode"
          >
            <template v-if="!rawRecords.length && !processedRecords.length" #import-guide>
              <FileUpload :is-dark-mode="isDarkMode" @file-uploaded="handleFileUploaded" />
            </template>
            <template #subsidy>
              <SubsidyPreview
                :totalOvertime="currentMonthStats.netOvertime"
                :lateArrivalHours="currentMonthStats.lateArrivalHours"
                :grossOvertime="currentMonthStats.totalOvertime"
                :duty-rules="dutyRules"
                :isDarkMode="isDarkMode"
              />
            </template>
          </Statistics>
        </div>
      </div>
    </main>

    <!-- 按日期范围删除打卡记录 -->
    <div v-if="showDeleteModal" class="delete-modal-overlay" @click="closeDeleteModal">
      <div class="delete-modal" :class="{ 'dark': isDarkMode }" @click.stop>
        <div class="delete-modal-header">
          <h3>删除打卡记录</h3>
          <button class="delete-modal-close" @click="closeDeleteModal">×</button>
        </div>
        <div class="delete-modal-body">
          <p class="delete-hint">
            选择要删除的日期范围（含首尾两天，最小 1 天）。该范围内的导入记录、自定义记录和排除设置都会被删除，且不可撤销。重新导入包含这些日期的 Excel 后可恢复。
          </p>
          <div class="delete-range">
            <label>
              开始日期
              <input type="date" v-model="deleteStartDate" :class="{ 'dark': isDarkMode }" @change="deleteError = ''" />
            </label>
            <label>
              结束日期
              <input type="date" v-model="deleteEndDate" :class="{ 'dark': isDarkMode }" @change="deleteError = ''" />
            </label>
          </div>
          <p v-if="deleteError" class="delete-error">{{ deleteError }}</p>
          <div class="delete-modal-actions">
            <button class="btn-secondary" :class="{ 'dark': isDarkMode }" @click="closeDeleteModal">
              取消
            </button>
            <button class="btn-danger" @click="confirmDeleteRange">
              删除记录
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 导出打卡记录：选择日期范围后导出，文件名带该范围 -->
    <ExportDialog
      :visible="showExportDialog"
      :is-dark-mode="isDarkMode"
      :available-dates="exportableDates"
      @close="showExportDialog = false"
      @confirm="handleExportConfirm"
    />
  </div>
</template>

<script setup>
import { ref, onMounted, onUnmounted, computed, watch } from 'vue'
import FileUpload from './components/FileUpload.vue'
import Statistics from './components/Statistics.vue'
import SubsidyPreview from './components/SubsidyPreview.vue'
import MonthTabs from './components/MonthTabs.vue'
import ExportDialog from './components/ExportDialog.vue'
import { parseExcel, parseDetailSheets } from './utils/excelParser.js'
import { exportToExcel } from './utils/excelExporter.js'
import { exportElementAsPng } from './utils/imageExporter.js'
import { processClockRecords, calculateTotalOvertime, calculateTotalLateArrival } from './utils/overtimeCalculator.js'
import { getRemainingWorkdays, getTotalWorkdaysInMonth, getWorkdaysInMonth, parseDate } from './utils/workdayCalculator.js'
import { detectMonths, formatMonthName } from './utils/monthDetector.js'
import { formatDate, loadAnnualCalendar } from './utils/holidays.js'
import { getDutyRules } from './utils/dutyRules.js'

const isDarkMode = ref(false)
const monthsData = ref([]) // 存储所有月份的数据
const activeMonth = ref(null) // 当前选中的月份
const rawRecords = ref([])
const processedRecords = ref([]) // 处理后的打卡记录
const isExporting = ref(false) // 图片生成中状态，避免重复点击产生多次下载
const isSideBarPeeking = ref(true) // 进入页面时先展开操作栏提示入口，3 秒后收起
let sideBarPeekTimer = null

// 自定义配置数据结构
const customConfig = ref({
  // 工作日自定义：添加的工作日（如调休的周六日）
  customWorkdays: [],
  // 排除的工作日（从工作日中排除）
  excludedWorkdays: [],
  // 强制设为非工作日（如调休后的工作日设为休息）
  customNonWorkdays: [],
  // 打卡记录自定义：排除的打卡记录日期
  excludedClockRecords: [],
  // 新增的打卡记录：{ date: '2025-12-01', time: '20:30' }
  customClockRecords: [],
  // 值班周：各周周一日期，如 '2026-04-07'
  dutyWeekStarts: [],
  // 用户自定义值班规则，null 表示默认
  dutyRules: null
})

const dutyRules = computed(() => getDutyRules(customConfig.value))

// 是否有可导出的打卡数据（导入记录或手动补录记录），无数据时禁用图片导出
const hasAnyRecords = computed(() => {
  return rawRecords.value.length > 0 ||
    (customConfig.value.customClockRecords || []).length > 0
})

// 导出范围弹窗是否打开
const showExportDialog = ref(false)

// 可导出日期（导入记录 + 手动补卡）升序，用于弹窗默认范围和导出按钮禁用状态
const exportableDates = computed(() => {
  const dateSet = new Set()
  const toDateKey = (value) => {
    const text = String(value || '').trim()
    // 先匹配 YYYY-MM-DD / YYYY/M/D 前缀，避免 ISO 日期按 UTC 解析导致时区偏移
    const isoMatch = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/)
    if (isoMatch) {
      return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`
    }
    const date = parseDate(text)
    return date ? formatDate(date) : ''
  }

  rawRecords.value.forEach((record) => {
    const dateKey = toDateKey(record.date)
    if (dateKey) {
      dateSet.add(dateKey)
    }
  })
  ;(customConfig.value.customClockRecords || []).forEach((record) => {
    const dateKey = toDateKey(record.date)
    if (dateKey) {
      dateSet.add(dateKey)
    }
  })
  return Array.from(dateSet).sort()
})

function migrateCustomClockRecords(records = []) {
  return records.map((record) => ({
    date: record.date,
    clockIn: record.clockIn || '',
    clockOut: record.clockOut || record.time || ''
  }))
}

// 当前月份的统计数据
const currentMonthStats = computed(() => {
  if (!activeMonth.value) return null
  const monthData = monthsData.value.find(m => 
    m.year === activeMonth.value.year && m.month === activeMonth.value.month
  )
  if (monthData) {
    return monthData.stats
  }
  // 如果没有数据，直接计算当前月份的统计数据（即使没有打卡记录）
  return calculateMonthStatistics(activeMonth.value.year, activeMonth.value.month)
})

// 从localStorage加载数据
onMounted(() => {
  // 首次进入页面时短暂展开操作栏，提示操作入口存在；3 秒后自动收起
  sideBarPeekTimer = setTimeout(() => {
    isSideBarPeeking.value = false
  }, 3000)

  // 加载主题设置
  const savedTheme = localStorage.getItem('theme')
  if (savedTheme === 'dark') {
    isDarkMode.value = true
    document.documentElement.classList.add('dark')
  }

  // 加载自定义配置
  const savedConfig = localStorage.getItem('customConfig')
  if (savedConfig) {
    try {
      const parsed = JSON.parse(savedConfig)
      // 确保所有字段都存在
      customConfig.value = {
        customWorkdays: parsed.customWorkdays || [],
        excludedWorkdays: parsed.excludedWorkdays || [],
        customNonWorkdays: parsed.customNonWorkdays || [],
        excludedClockRecords: parsed.excludedClockRecords || [],
        customClockRecords: migrateCustomClockRecords(parsed.customClockRecords || []),
        dutyWeekStarts: parsed.dutyWeekStarts || [],
        dutyRules: parsed.dutyRules || null
      }
    } catch (e) {
      console.error('加载自定义配置失败:', e)
      // 使用默认值
      customConfig.value = {
        customWorkdays: [],
        excludedWorkdays: [],
        customNonWorkdays: [],
        excludedClockRecords: [],
        customClockRecords: [],
        dutyWeekStarts: [],
        dutyRules: null
      }
    }
  }

  // 加载统计数据
  const savedStatistics = localStorage.getItem('statistics')
  
  // 获取当前月份作为默认值
  const today = new Date()
  const currentYear = today.getFullYear()
  const currentMonth = today.getMonth() + 1
  
  if (savedStatistics) {
    try {
      const data = JSON.parse(savedStatistics)
      monthsData.value = data.monthsData || []
      rawRecords.value = data.rawRecords || []
      processedRecords.value = data.processedRecords || []
      
      // 恢复选中的月份，默认选择当前月份
      const savedActiveMonth = data.activeMonth
      if (savedActiveMonth) {
        activeMonth.value = savedActiveMonth
      } else if (monthsData.value.length > 0) {
        // 如果没有保存的选中月份，选择当前月份或第一个月份
        const currentMonthData = monthsData.value.find(m => 
          m.year === currentYear && m.month === currentMonth
        )
        activeMonth.value = currentMonthData 
          ? { year: currentYear, month: currentMonth }
          : { year: monthsData.value[0].year, month: monthsData.value[0].month }
      } else {
        // 如果没有数据，默认显示当前月份
        activeMonth.value = { year: currentYear, month: currentMonth }
      }
    } catch (e) {
      console.error('加载统计数据失败:', e)
      // 如果加载失败，默认显示当前月份
      activeMonth.value = { year: currentYear, month: currentMonth }
    }
  } else {
    // 如果没有保存的数据，默认显示当前月份
    activeMonth.value = { year: currentYear, month: currentMonth }
  }

  // 读取旧缓存后按当前规则重算，确保规则变更对已保存数据生效。
  refreshStatistics()
})

// 官方日历异步到达时也重算已有月份，保留当前选中月份及手动设置。
const refreshStatistics = () => {
  const savedActiveMonth = activeMonth.value
  processedRecords.value = processClockRecords(rawRecords.value, customConfig.value)
  // 保留缓存里已有的月份（可能含仅自定义记录的月份），再与打卡记录识别出的月份合并
  const monthMap = new Map()
  monthsData.value.forEach(({ year, month }) => {
    monthMap.set(`${year}-${month}`, { year, month })
  })
  detectMonths(rawRecords.value).forEach(({ year, month }) => {
    monthMap.set(`${year}-${month}`, { year, month })
  })
  monthsData.value = Array.from(monthMap.values())
    .sort((a, b) => (a.year !== b.year ? a.year - b.year : a.month - b.month))
    .map(({ year, month }) => ({
      year,
      month,
      stats: calculateMonthStatistics(year, month)
    }))
  activeMonth.value = savedActiveMonth
  saveToLocalStorage()
}

// 恢复缓存、导入记录或切换月份时按需加载；年初、年末日历还会显示相邻年份的日期。
watch([activeMonth, rawRecords], () => {
  const current = activeMonth.value
  if (!current) return
  const years = new Set(monthsData.value.map(({ year }) => year))
  years.add(current.year)
  if (current.month === 1) years.add(current.year - 1)
  if (current.month === 12) years.add(current.year + 1)

  for (const year of years) {
    loadAnnualCalendar(year).then((loaded) => {
      if (loaded) refreshStatistics()
    })
  }
})

// 页面卸载时清理操作栏提示计时器
onUnmounted(() => {
  clearTimeout(sideBarPeekTimer)
})

// 切换主题
const toggleTheme = () => {
  isDarkMode.value = !isDarkMode.value
  if (isDarkMode.value) {
    document.documentElement.classList.add('dark')
    localStorage.setItem('theme', 'dark')
  } else {
    document.documentElement.classList.remove('dark')
    localStorage.setItem('theme', 'light')
  }
}

// 合并日期列表（并集去重），用于把导出文件里的配置并入本机设置
const mergeDateLists = (localDates, importedDates) => {
  return Array.from(new Set([...(localDates || []), ...(importedDates || [])])).sort()
}

// 恢复导出文件附带的记录配置：日期类配置取并集，值班规则仅在本机未设置时恢复，避免覆盖当前设置
const mergeImportedConfig = (local, imported) => ({
  ...local,
  customWorkdays: mergeDateLists(local.customWorkdays, imported.customWorkdays),
  excludedWorkdays: mergeDateLists(local.excludedWorkdays, imported.excludedWorkdays),
  customNonWorkdays: mergeDateLists(local.customNonWorkdays, imported.customNonWorkdays),
  excludedClockRecords: mergeDateLists(local.excludedClockRecords, imported.excludedClockRecords),
  dutyWeekStarts: mergeDateLists(local.dutyWeekStarts, imported.dutyWeekStarts),
  dutyRules: local.dutyRules || imported.dutyRules || null
})

// 处理文件上传
const handleFileUploaded = async (file) => {
  console.log('📤 [文件上传] 开始处理文件:', file.name)
  try {
    const { details, config } = await parseExcel(file)
    console.log('📤 [文件上传] Excel解析完成，详情Sheet数:', details ? details.length : 0)

    const newRecords = parseDetailSheets(details)
    console.log('📤 [文件上传] 解析出下班记录数:', newRecords.length)
    
    // 合并新记录和现有记录，去重处理
    const mergedRecords = mergeRecords(rawRecords.value, newRecords)
    console.log('📤 [文件上传] 合并后记录数:', mergedRecords.length, '(原有:', rawRecords.value.length, '新增:', newRecords.length, ')')
    
    rawRecords.value = mergedRecords

    // 导入覆盖：Excel 中出现的日期以 Excel 数据为准，清除这些日期原有的自定义/排除配置
    const importedDateSet = new Set()
    newRecords.forEach((record) => {
      const date = parseDate(record.date)
      if (date) {
        importedDateSet.add(formatDate(date))
      }
    })
    if (importedDateSet.size > 0) {
      customConfig.value = {
        ...customConfig.value,
        customClockRecords: (customConfig.value.customClockRecords || []).filter(
          (record) => !importedDateSet.has(record.date)
        ),
        excludedClockRecords: (customConfig.value.excludedClockRecords || []).filter(
          (date) => !importedDateSet.has(date)
        )
      }
    }

    // 导出文件带「记录配置」时恢复工作日三态、排除日期、值班周与值班规则
    if (config) {
      customConfig.value = mergeImportedConfig(customConfig.value, config)
    }

    // 处理记录并计算统计
    calculateAllMonthsStatistics(mergedRecords)
  } catch (error) {
    console.error('❌ [文件上传] 处理失败:', error)
    alert('处理文件失败: ' + error.message)
  }
}

// 合并导入记录：Excel 中出现的日期直接覆盖浏览器中的旧数据，未出现的日期保持不变
const mergeRecords = (existingRecords, newRecords) => {
  console.log('🔄 [记录合并] 开始合并记录 - 原有:', existingRecords.length, '新增:', newRecords.length)
  const dateMap = new Map()

  const upsertRecord = (record, overwrite) => {
    const date = parseDate(record.date)
    if (!date) {
      console.warn('⚠️ [记录合并] 无法解析日期:', record.date)
      return false
    }

    const dateStr = formatDate(date)
    const normalized = {
      ...record,
      date: record.date,
      clockIn: record.clockIn || '',
      clockOut: record.clockOut || record.time || ''
    }

    if (!dateMap.has(dateStr) || overwrite) {
      dateMap.set(dateStr, normalized)
    }
    return true
  }

  existingRecords.forEach((record) => upsertRecord(record, false))
  // 导入数据整体覆盖同一日期的旧记录
  newRecords.forEach((record) => upsertRecord(record, true))

  const result = Array.from(dateMap.values())
  result.sort((a, b) => {
    const dateA = parseDate(a.date)
    const dateB = parseDate(b.date)
    if (!dateA || !dateB) return 0
    return dateA.getTime() - dateB.getTime()
  })

  return result
}

// 计算所有月份的统计数据
const calculateAllMonthsStatistics = (records) => {
  // 处理打卡记录（考虑自定义配置）
  processedRecords.value = processClockRecords(records, customConfig.value)
  
  // 识别所有月份
  const months = detectMonths(records)
  
  // 为每个月份计算统计数据
  const newMonthsData = months.map(({ year, month }) => {
    const stats = calculateMonthStatistics(year, month)
    return {
      year,
      month,
      stats
    }
  })
  
  // 合并新月份数据和现有月份数据，避免覆盖已有月份
  const existingMonthsMap = new Map()
  monthsData.value.forEach(m => {
    const key = `${m.year}-${m.month}`
    existingMonthsMap.set(key, m)
  })
  
  // 更新或添加新月份数据
  newMonthsData.forEach(newMonth => {
    const key = `${newMonth.year}-${newMonth.month}`
    existingMonthsMap.set(key, newMonth)
  })
  
  // 转换为数组并排序（按年月）
  monthsData.value = Array.from(existingMonthsMap.values()).sort((a, b) => {
    if (a.year !== b.year) {
      return a.year - b.year
    }
    return a.month - b.month
  })
  
  // 设置默认选中的月份（只在没有选中月份或选中月份不在数据中时才设置）
  if (monthsData.value.length > 0) {
    // 如果已有选中的月份，检查是否还在数据中
    if (activeMonth.value) {
      const exists = monthsData.value.find(m => 
        m.year === activeMonth.value.year && m.month === activeMonth.value.month
      )
      if (exists) {
        // 选中的月份还在，保持不变
        return
      }
    }
    
    // 没有选中月份或选中的月份不在数据中，设置默认月份
    const today = new Date()
    const currentYear = today.getFullYear()
    const currentMonth = today.getMonth() + 1
    
    const currentMonthData = monthsData.value.find(m => 
      m.year === currentYear && m.month === currentMonth
    )
    
    activeMonth.value = currentMonthData 
      ? { year: currentYear, month: currentMonth }
      : { year: monthsData.value[0].year, month: monthsData.value[0].month }
  }

  // 保存到localStorage
  saveToLocalStorage()
}

// 计算单个月份的统计数据
const calculateMonthStatistics = (year, month) => {
  console.log(`📊 [月份统计] 开始计算 ${year}年${month}月的统计数据`)
  console.log(`📊 [月份统计] 处理后的记录数: ${processedRecords.value.length}`)
  
  // 计算该月的加班时长（毛值）和「加班晚到」扣减
  const totalOvertime = calculateTotalOvertime(processedRecords.value, year, month)
  const lateArrivalHours = calculateTotalLateArrival(processedRecords.value, year, month)
  // 月合计按净时长参与补贴档位和剩余时长计算；每日展示仍使用毛值
  const netOvertime = Math.max(0, totalOvertime - lateArrivalHours)
  console.log(`📊 [月份统计] ${year}年${month}月 - 毛加班时长: ${totalOvertime}小时，加班晚到: ${lateArrivalHours}小时，净时长: ${netOvertime}小时`)
  
  // 计算实际上班天数（有打卡记录的日期，即使缺卡也算）
  const actualWorkedDays = processedRecords.value.filter(r => {
    if (!r.date) return false
    const date = new Date(r.date + 'T00:00:00')
    return date.getFullYear() === year && date.getMonth() + 1 === month
  }).length
  
  // 获取该月总工作日数（考虑工作日自定义）
  const totalWorkdays = getTotalWorkdaysInMonth(year, month, customConfig.value)
  
  // 计算已过去的工作日（从月初到今天）
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const todayStr = formatDate(today)
  
  const allWorkdays = getWorkdaysInMonth(year, month, customConfig.value)
  
  // 判断是否是过去的月份
  const isPastMonth = year < today.getFullYear() || 
                      (year === today.getFullYear() && month < today.getMonth() + 1)
  
  let pastWorkdaysCount = 0
  if (isPastMonth) {
    // 如果是过去的月份，已过去工作日 = 总工作日
    pastWorkdaysCount = totalWorkdays
  } else if (year === today.getFullYear() && month === today.getMonth() + 1) {
    // 如果是当前月份，统计今天之前的工作日
    pastWorkdaysCount = allWorkdays.filter(dateStr => dateStr < todayStr).length
  } else {
    // 如果是未来月份，已过去工作日 = 0
    pastWorkdaysCount = 0
  }
  
  // 计算剩余工作日
  const remainingWorkdays = getRemainingWorkdays(year, month, actualWorkedDays, customConfig.value)
  
  // 计算距离22小时还差多少（按扣减加班晚到后的净时长）
  const targetHours = dutyRules.value.subsidyMinHours ?? 22
  const remainingHours = Math.max(0, targetHours - netOvertime)

  // 计算平均每天需要加班多少小时
  const avgHoursPerDay = remainingWorkdays > 0 ? (remainingHours / remainingWorkdays) : 0

  return {
    totalOvertime, // 毛加班时长（每日展示口径）
    lateArrivalHours, // 当月加班晚到审批合计（仅月合计扣减）
    netOvertime, // 扣减加班晚到后的月合计，用于补贴和剩余时长
    actualWorkedDays, // 实际上班天数（有打卡记录的天数）
    totalWorkdays, // 总工作日数
    pastWorkdays: pastWorkdaysCount, // 已过去的工作日数
    remainingWorkdays,
    remainingHours,
    avgHoursPerDay
  }
}

// 切换月份
const handleMonthChange = (monthItem) => {
  activeMonth.value = monthItem
  saveToLocalStorage()
}

// 更新自定义配置
const updateCustomConfig = (config) => {
  customConfig.value = config
  // 保存当前选中的月份，避免重新计算时被重置
  const savedActiveMonth = activeMonth.value
  
  // 无论是否有原始记录，都要重新处理打卡记录（包括自定义记录）
  processedRecords.value = processClockRecords(rawRecords.value, customConfig.value)
  
  if (rawRecords.value.length > 0) {
    // 如果有原始记录，重新计算所有月份的统计数据
    calculateAllMonthsStatistics(rawRecords.value)
    // 恢复之前选中的月份
    if (savedActiveMonth) {
      activeMonth.value = savedActiveMonth
    }
  } else {
    // 如果没有原始记录，但可能有自定义记录，需要更新当前月份的统计数据
    // 通过触发 currentMonthStats 的重新计算来实现
    // 由于 currentMonthStats 是计算属性，它会自动使用更新后的 processedRecords
    // 但需要确保 monthsData 中包含当前月份
    if (activeMonth.value) {
      const { year, month } = activeMonth.value
      const existingMonthData = monthsData.value.find(m => 
        m.year === year && m.month === month
      )
      if (existingMonthData) {
        // 更新现有月份的数据
        existingMonthData.stats = calculateMonthStatistics(year, month)
      } else {
        // 添加当前月份的数据
        monthsData.value.push({
          year,
          month,
          stats: calculateMonthStatistics(year, month)
        })
      }
    }
  }
  
  saveToLocalStorage()
}

// 打开导出范围选择弹窗
const openExportDialog = () => {
  if (exportableDates.value.length === 0) {
    alert('没有可导出的打卡记录')
    return
  }
  showExportDialog.value = true
}

// 按用户选择的范围导出；文件名与概况页都会带上该范围
const handleExportConfirm = ({ startDate, endDate }) => {
  showExportDialog.value = false
  try {
    exportToExcel({
      records: rawRecords.value,
      customConfig: customConfig.value,
      startDate,
      endDate
    })
  } catch (error) {
    console.error('❌ [导出] 导出失败:', error)
    alert('导出失败: ' + error.message)
  }
}

// 删除打卡记录弹窗状态
const showDeleteModal = ref(false)
const deleteStartDate = ref('')
const deleteEndDate = ref('')
const deleteError = ref('')

// 打开删除弹窗，默认范围为今天（最小 1 天，可按需调整）
const openDeleteModal = () => {
  const todayStr = formatDate(new Date())
  deleteStartDate.value = todayStr
  deleteEndDate.value = todayStr
  deleteError.value = ''
  showDeleteModal.value = true
}

const closeDeleteModal = () => {
  showDeleteModal.value = false
  deleteError.value = ''
}

// 判断 YYYY-MM-DD 日期是否在闭区间内
const isDateInRange = (dateStr, start, end) => dateStr >= start && dateStr <= end

// 重新计算所有已加载月份的统计，并保证当前月份存在
const recalculateMonthsStatistics = () => {
  monthsData.value = monthsData.value.map((monthData) => ({
    ...monthData,
    stats: calculateMonthStatistics(monthData.year, monthData.month)
  }))

  if (!activeMonth.value) {
    return
  }

  const exists = monthsData.value.some(
    (monthData) => monthData.year === activeMonth.value.year && monthData.month === activeMonth.value.month
  )
  if (!exists) {
    monthsData.value.push({
      year: activeMonth.value.year,
      month: activeMonth.value.month,
      stats: calculateMonthStatistics(activeMonth.value.year, activeMonth.value.month)
    })
    monthsData.value.sort((a, b) => (a.year !== b.year ? a.year - b.year : a.month - b.month))
  }
}

/**
 * 将当前页面完整截取为 PNG 图片并下载，文件名包含当前选中月份和导出日期。
 * 生成期间按钮进入禁用态，避免重复点击产生多次下载。
 */
const exportImage = async () => {
  if (isExporting.value || !hasAnyRecords.value) return

  isExporting.value = true
  try {
    const element = document.querySelector('.app')
    const today = new Date()
    const dateStr = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(today.getDate()).padStart(2, '0')}`
    const monthPart = activeMonth.value
      ? `${activeMonth.value.year}年${activeMonth.value.month}月`
      : ''
    const filename = monthPart
      ? `打卡统计_${monthPart}_${dateStr}`
      : `打卡统计_${dateStr}`

    await exportElementAsPng(element, {
      filename,
      // 跟随当前主题，深色模式使用深色背景，避免导出图片出现透明底
      backgroundColor: isDarkMode.value ? '#1a1a1a' : '#ffffff',
      // 截图范围包含左侧悬浮栏，克隆文档中恢复按钮文案，避免图片里出现「生成中…」
      onClone: (clonedDocument) => {
        const label = clonedDocument.querySelector('#export-image-btn .action-label')
        if (label) {
          label.textContent = '导出图片'
        }
        const button = clonedDocument.getElementById('export-image-btn')
        if (button) {
          button.disabled = false
        }
      }
    })
    console.log('✅ [图片导出] 导出完成:', filename)
  } catch (error) {
    console.error('❌ [图片导出] 导出失败:', error)
    alert('导出图片失败: ' + error.message)
  } finally {
    isExporting.value = false
  }
}

/**
 * 删除日期范围内的打卡记录：同时移除导入记录、自定义记录和排除设置
 * 删除后重新计算统计；重新导入包含这些日期的 Excel 可恢复
 */
const deleteRecordsInRange = (start, end) => {
  rawRecords.value = rawRecords.value.filter((record) => {
    const date = parseDate(record.date)
    // 无法解析日期的记录保留，避免误删
    return !date || !isDateInRange(formatDate(date), start, end)
  })

  customConfig.value = {
    ...customConfig.value,
    customClockRecords: (customConfig.value.customClockRecords || []).filter(
      (record) => !isDateInRange(record.date, start, end)
    ),
    excludedClockRecords: (customConfig.value.excludedClockRecords || []).filter(
      (date) => !isDateInRange(date, start, end)
    )
  }

  processedRecords.value = processClockRecords(rawRecords.value, customConfig.value)
  recalculateMonthsStatistics()
  saveToLocalStorage()
}

// 弹窗内确认删除（日期范围校验）
const confirmDeleteRange = () => {
  const start = deleteStartDate.value
  const end = deleteEndDate.value

  if (!start || !end) {
    deleteError.value = '请选择开始日期和结束日期'
    return
  }

  if (start > end) {
    deleteError.value = '开始日期不能晚于结束日期'
    return
  }

  deleteRecordsInRange(start, end)
  closeDeleteModal()
}

// 处理日历右键删除单日记录（Statistics 已二次确认）
const handleDeleteRecordsRequest = ({ start, end }) => {
  if (!start || !end) {
    return
  }
  deleteRecordsInRange(start, end)
}

// 保存到localStorage
const saveToLocalStorage = () => {
  localStorage.setItem('customConfig', JSON.stringify(customConfig.value))
  if (monthsData.value.length > 0) {
    localStorage.setItem('statistics', JSON.stringify({
      monthsData: monthsData.value,
      rawRecords: rawRecords.value,
      processedRecords: processedRecords.value,
      activeMonth: activeMonth.value
    }))
  }
}
</script>

<style scoped>
.delete-modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}

.delete-modal {
  background: white;
  border-radius: 12px;
  max-width: 460px;
  width: 90%;
  max-height: 80vh;
  overflow: auto;
  color: #333;
}

.delete-modal.dark {
  background: #2a2a2a;
  color: #e0e0e0;
}

.delete-modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1.5rem;
  border-bottom: 1px solid #e0e0e0;
}

.delete-modal.dark .delete-modal-header {
  border-bottom-color: #444;
}

.delete-modal-header h3 {
  margin: 0;
}

.delete-modal-close {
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

.delete-modal.dark .delete-modal-close {
  color: #aaa;
}

.delete-modal-close:hover {
  color: #333;
}

.delete-modal.dark .delete-modal-close:hover {
  color: #e0e0e0;
}

.delete-modal-body {
  padding: 1.5rem;
}

.delete-hint {
  color: #666;
  font-size: 0.9rem;
  margin-bottom: 1.25rem;
}

.delete-modal.dark .delete-hint {
  color: #aaa;
}

.delete-range {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.delete-range label {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  font-weight: 500;
}

.delete-range input {
  padding: 0.65rem;
  border: 1px solid #ddd;
  border-radius: 6px;
  font-size: 1rem;
  color: #333;
  background: white;
}

.delete-range input.dark {
  background: #333;
  border-color: #555;
  color: #e0e0e0;
}

.delete-error {
  margin-top: 0.75rem;
  color: #e53935;
  font-size: 0.9rem;
}

.delete-modal-actions {
  display: flex;
  gap: 1rem;
  justify-content: flex-end;
  margin-top: 1.5rem;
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

.btn-danger {
  padding: 0.75rem 1.5rem;
  background: #e53935;
  color: white;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  font-size: 1rem;
  transition: background 0.2s;
}

.btn-danger:hover {
  background: #c62828;
}
</style>


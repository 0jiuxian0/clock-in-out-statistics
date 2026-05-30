import { parseDate } from './workdayCalculator.js'
import { formatDate } from './holidays.js'
import { isDutyWeek } from './weekUtils.js'
import { isWorkday, getWorkdayState } from './workdayCalculator.js'
import { getDutyRules, parseRuleTime } from './dutyRules.js'

/**
 * 解析时间字符串为小时数
 * @param {string} timeStr - 时间字符串，如 "20:09" 或 "20:09:00"
 * @returns {number|null} 小时数（24小时制）
 */
export function parseTime(timeStr) {
  if (!timeStr) {
    return null
  }

  const parts = String(timeStr).split(':')
  if (parts.length >= 2) {
    const hours = parseInt(parts[0], 10)
    const minutes = parseInt(parts[1], 10)
    if (Number.isNaN(hours) || Number.isNaN(minutes)) {
      return null
    }
    return hours + minutes / 60
  }

  return null
}

function roundDownToUnit(hours, unit) {
  if (unit <= 0) {
    return hours
  }
  return Math.floor(hours / unit) * unit
}

function overlapHours(rangeStart, rangeEnd, breakStart, breakEnd) {
  if (
    rangeStart === null ||
    rangeEnd === null ||
    breakStart === null ||
    breakEnd === null ||
    rangeEnd <= rangeStart ||
    breakEnd <= breakStart
  ) {
    return 0
  }

  const start = Math.max(rangeStart, breakStart)
  const end = Math.min(rangeEnd, breakEnd)
  return Math.max(0, end - start)
}

/**
 * 工作日值班时长（门槛 + 起算点）
 */
export function calculateWorkdayHours(clockOut, { isDutyWeek: isDutyWeekFlag = false, rules } = {}) {
  if (!clockOut || !rules) {
    return 0
  }

  const time = parseTime(clockOut)
  if (time === null) {
    return 0
  }

  const threshold = parseRuleTime(
    isDutyWeekFlag ? rules.thresholdDutyWeek : rules.thresholdNormal
  )
  const overtimeStart = parseRuleTime(rules.overtimeStart)

  if (threshold === null || overtimeStart === null || time < threshold) {
    return 0
  }

  const overtimeHours = time - overtimeStart
  return roundDownToUnit(overtimeHours, rules.roundUnit)
}

/**
 * 非工作日值班时长（扣除休息时段）
 */
export function calculateNonWorkdayHours(clockIn, clockOut, rules) {
  if (!clockIn || !clockOut || !rules) {
    return 0
  }

  const start = parseTime(clockIn)
  const end = parseTime(clockOut)
  if (start === null || end === null || end <= start) {
    return 0
  }

  let hours = end - start
  for (const breakPeriod of rules.nonWorkdayBreaks || []) {
    const breakStart = parseRuleTime(breakPeriod.start)
    const breakEnd = parseRuleTime(breakPeriod.end)
    hours -= overlapHours(start, end, breakStart, breakEnd)
  }

  return roundDownToUnit(Math.max(0, hours), rules.roundUnit)
}

/**
 * 统一计算某日值班时长
 */
export function calculateHoursForDate({ dateStr, clockIn, clockOut }, customConfig = {}) {
  if (getWorkdayState(dateStr, customConfig) === 'excluded') {
    return 0
  }

  const rules = getDutyRules(customConfig)
  const clockOutTime = clockOut || ''
  const clockInTime = clockIn || ''

  if (isWorkday(dateStr, customConfig)) {
    return calculateWorkdayHours(clockOutTime, {
      isDutyWeek: isDutyWeek(dateStr, customConfig.dutyWeekStarts || []),
      rules
    })
  }

  return calculateNonWorkdayHours(clockInTime, clockOutTime, rules)
}

/**
 * @deprecated 保留兼容，内部转 calculateWorkdayHours
 */
export function calculateOvertimeHours(clockTime, { isDutyWeek: isDutyWeekFlag = false, rules = null } = {}) {
  const effectiveRules = rules || getDutyRules({})
  return calculateWorkdayHours(clockTime, { isDutyWeek: isDutyWeekFlag, rules: effectiveRules })
}

function normalizeCustomRecord(record) {
  return {
    date: record.date,
    clockIn: record.clockIn || '',
    clockOut: record.clockOut || record.time || ''
  }
}

function buildProcessedRecord({
  dateStr,
  originalDate,
  clockIn,
  clockOut,
  customConfig,
  isCustom = false
}) {
  const isNonWorkday = !isWorkday(dateStr, customConfig)
  const overtimeHours = calculateHoursForDate(
    { dateStr, clockIn, clockOut },
    customConfig
  )

  return {
    date: dateStr,
    originalDate: originalDate || dateStr,
    clockIn,
    clockOut,
    clockTime: clockOut,
    overtimeHours,
    isNonWorkday,
    hasClockRecord: true,
    isCustom
  }
}

function mergeRecordFields(existing, incoming) {
  const next = {
    clockIn: existing.clockIn || '',
    clockOut: existing.clockOut || existing.clockTime || ''
  }

  if (incoming.clockIn) {
    const existingIn = parseTime(next.clockIn)
    const incomingIn = parseTime(incoming.clockIn)
    if (!next.clockIn || (incomingIn !== null && existingIn !== null && incomingIn < existingIn)) {
      next.clockIn = incoming.clockIn
    } else if (!next.clockIn) {
      next.clockIn = incoming.clockIn
    }
  }

  if (incoming.clockOut) {
    const existingOut = parseTime(next.clockOut)
    const incomingOut = parseTime(incoming.clockOut)
    if (!next.clockOut || (incomingOut !== null && existingOut !== null && incomingOut > existingOut)) {
      next.clockOut = incoming.clockOut
    } else if (!next.clockOut) {
      next.clockOut = incoming.clockOut
    }
  }

  return next
}

/**
 * 处理打卡记录，计算值班时长
 */
export function processClockRecords(records, customConfig = {}) {
  console.log('🔄 [记录处理] 开始处理打卡记录')
  console.log('🔄 [记录处理] 原始记录数量:', records.length)

  const excludedClockRecords = customConfig.excludedClockRecords || []
  const customClockRecords = customConfig.customClockRecords || []

  const dateMap = new Map()
  let processedCount = 0
  let skippedCount = 0

  customClockRecords.forEach((customRecord) => {
    const normalized = normalizeCustomRecord(customRecord)
    const dateStr = normalized.date
    if (!dateStr) {
      return
    }

    dateMap.set(
      dateStr,
      buildProcessedRecord({
        dateStr,
        originalDate: dateStr,
        clockIn: normalized.clockIn,
        clockOut: normalized.clockOut,
        customConfig,
        isCustom: true
      })
    )
    processedCount++
  })

  records.forEach((record, index) => {
    const date = parseDate(record.date)
    if (!date) {
      skippedCount++
      if (index < 3) {
        console.warn(`⚠️ [记录处理] 记录 ${index} 日期解析失败:`, record.date)
      }
      return
    }

    const dateStr = formatDate(date)

    if (excludedClockRecords.includes(dateStr)) {
      skippedCount++
      return
    }

    if (dateMap.has(dateStr) && dateMap.get(dateStr).isCustom) {
      skippedCount++
      return
    }

    const incoming = {
      clockIn: record.clockIn || '',
      clockOut: record.clockOut || record.time || ''
    }

    if (!dateMap.has(dateStr)) {
      dateMap.set(
        dateStr,
        buildProcessedRecord({
          dateStr,
          originalDate: record.date,
          clockIn: incoming.clockIn,
          clockOut: incoming.clockOut,
          customConfig,
          isCustom: false
        })
      )
      processedCount++
    } else {
      const existing = dateMap.get(dateStr)
      const merged = mergeRecordFields(existing, incoming)
      dateMap.set(
        dateStr,
        buildProcessedRecord({
          dateStr,
          originalDate: existing.originalDate,
          clockIn: merged.clockIn,
          clockOut: merged.clockOut,
          customConfig,
          isCustom: false
        })
      )
    }
  })

  const result = Array.from(dateMap.values())
  console.log(`✅ [记录处理] 处理完成 - 处理了 ${processedCount} 条记录，跳过 ${skippedCount} 条`)
  return result
}

/**
 * 计算当月总值班时长
 */
export function calculateTotalOvertime(processedRecords, year, month) {
  let total = 0

  processedRecords.forEach((record) => {
    if (!record.date) {
      return
    }

    const date = new Date(record.date + 'T00:00:00')
    if (date.getFullYear() === year && date.getMonth() + 1 === month) {
      total += record.overtimeHours || 0
    }
  })

  return total
}

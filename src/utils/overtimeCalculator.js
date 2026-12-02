import { parseDate } from './workdayCalculator.js'
import { formatDate } from './holidays.js'
import { isDutyWeek } from './weekUtils.js'
import { isWorkday, getWorkdayState } from './workdayCalculator.js'
import { getDutyRules, parseRuleTime } from './dutyRules.js'

/**
 * 解析时间字符串为小时数
 * 支持跨天写法：“次日00:02” 按 24:02 计算，便于与当天 19:00 起算的值班时长直接相减
 * @param {string} timeStr - 时间字符串，如 "20:09"、"20:09:00" 或 "次日00:02"
 * @returns {number|null} 小时数（24小时制，跨天时大于 24）
 */
export function parseTime(timeStr) {
  if (!timeStr) {
    return null
  }

  let text = String(timeStr).trim()
  let dayOffset = 0
  if (text.startsWith('次日')) {
    dayOffset = 24
    text = text.slice(2).trim()
  }

  const parts = text.split(':')
  if (parts.length >= 2) {
    const hours = parseInt(parts[0], 10)
    const minutes = parseInt(parts[1], 10)
    if (Number.isNaN(hours) || Number.isNaN(minutes)) {
      return null
    }
    return dayOffset + hours + minutes / 60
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
  lateArrivalHours = 0,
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
    // 当天「加班晚到」审批小时数：只参与月合计扣减，不改变当天毛加班时长
    lateArrivalHours: Math.max(0, Number(lateArrivalHours) || 0),
    isNonWorkday,
    hasClockRecord: true,
    isCustom
  }
}

function mergeRecordFields(existing, incoming) {
  const next = {
    clockIn: existing.clockIn || '',
    clockOut: existing.clockOut || existing.clockTime || '',
    // 同一天重复导入时取较大值，避免同一审批被重复叠加
    lateArrivalHours: Math.max(
      Number(existing.lateArrivalHours) || 0,
      Number(incoming.lateArrivalHours) || 0
    )
  }

  if (incoming.clockIn) {
    const existingIn = parseTime(next.clockIn)
    const incomingIn = parseTime(incoming.clockIn)
    // 旧缓存里的异常时间允许被新的有效值覆盖
    if (!next.clockIn || (incomingIn !== null && (existingIn === null || incomingIn < existingIn))) {
      next.clockIn = incoming.clockIn
    }
  }

  if (incoming.clockOut) {
    const existingOut = parseTime(next.clockOut)
    const incomingOut = parseTime(incoming.clockOut)
    if (!next.clockOut || (incomingOut !== null && (existingOut === null || incomingOut > existingOut))) {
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
      // 自定义打卡只覆盖上下班时间，Excel「假勤申请」里的加班晚到审批仍按原始记录保留
      const customRecord = dateMap.get(dateStr)
      const lateArrivalHours = Math.max(
        Number(customRecord.lateArrivalHours) || 0,
        Number(record.lateArrivalHours) || 0
      )
      if (lateArrivalHours !== customRecord.lateArrivalHours) {
        dateMap.set(dateStr, buildProcessedRecord({
          dateStr,
          originalDate: customRecord.originalDate,
          clockIn: customRecord.clockIn,
          clockOut: customRecord.clockOut,
          lateArrivalHours,
          customConfig,
          isCustom: true
        }))
      }
      skippedCount++
      return
    }

    const incoming = {
      clockIn: record.clockIn || '',
      clockOut: record.clockOut || record.time || '',
      lateArrivalHours: record.lateArrivalHours || 0
    }

    if (!dateMap.has(dateStr)) {
      dateMap.set(
        dateStr,
        buildProcessedRecord({
          dateStr,
          originalDate: record.date,
          clockIn: incoming.clockIn,
          clockOut: incoming.clockOut,
          lateArrivalHours: incoming.lateArrivalHours,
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
          lateArrivalHours: merged.lateArrivalHours,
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
 * 计算当月总值班时长（毛值，未扣「加班晚到」）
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

/**
 * 计算当月「加班晚到」审批合计小时数。
 * 该值只在月合计统计时扣减，不改变每日毛值班时长。
 * @param {Array} processedRecords - 处理后的打卡记录
 * @param {number} year - 年份
 * @param {number} month - 月份（1-12）
 * @returns {number} 当月加班晚到小时数
 */
export function calculateTotalLateArrival(processedRecords, year, month) {
  let total = 0

  processedRecords.forEach((record) => {
    if (!record.date) {
      return
    }

    const date = new Date(record.date + 'T00:00:00')
    if (date.getFullYear() === year && date.getMonth() + 1 === month) {
      total += Number(record.lateArrivalHours) || 0
    }
  })

  // 审批时长通常是 0.5 的整数倍，这里避免浮点累加出现 0.999999 之类误差
  return Math.round(total * 100) / 100
}

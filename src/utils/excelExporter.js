import * as XLSX from 'xlsx'
import { parseDate } from './workdayCalculator.js'
import { formatDate } from './holidays.js'

/** 详情表列顺序：与导入解析按表头名匹配，顺序变化不影响再导入 */
const DETAIL_HEADERS = ['日期', '打卡类型', '实际打卡时间', '假勤申请', '数据来源', '是否排除']

/**
 * 将各种来源的日期统一成 YYYY-MM-DD。
 * ISO 字符串直接返回，避免 `new Date('YYYY-MM-DD')` 按 UTC 解析导致时区偏移。
 * @param {string} value - 原始日期文本
 * @returns {string} 无法解析时返回空串
 */
function toDateKey(value) {
  if (!value) {
    return ''
  }
  const text = String(value).trim()
  // 先匹配 YYYY-MM-DD / YYYY/M/D 前缀（可能带星期），避免按 UTC 解析产生时区偏移
  const isoMatch = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/)
  if (isoMatch) {
    const [, year, month, day] = isoMatch
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  }
  const date = parseDate(text)
  return date ? formatDate(date) : ''
}

/**
 * 在 YYYY-MM-DD 上增加天数，用于计算值班周覆盖范围。
 * @param {string} dateKey - YYYY-MM-DD
 * @param {number} days - 增加的天数
 * @returns {string} YYYY-MM-DD
 */
function addDays(dateKey, days) {
  const date = new Date(`${dateKey}T00:00:00`)
  date.setDate(date.getDate() + days)
  return formatDate(date)
}

/**
 * 整理出真正要导出的「有效记录」：
 * - 手动补卡时间优先于导入记录（与页面统计口径一致）；
 * - 同一天只保留一条，保留导入记录里的假勤申请与加班晚到小时数；
 * - 缺卡（上下班都为空）的记录也保留，避免再导入后上班天数变少。
 * @param {Array} records - rawRecords
 * @param {Array} customRecords - customConfig.customClockRecords
 * @returns {Array<Object>} 按日期升序
 */
function buildEffectiveRecords(records, customRecords) {
  const recordMap = new Map()

  ;(records || []).forEach((record) => {
    const dateKey = toDateKey(record.date)
    if (!dateKey) {
      return
    }
    recordMap.set(dateKey, {
      dateKey,
      displayDate: record.date || dateKey,
      clockIn: record.clockIn || '',
      clockOut: record.clockOut || record.time || '',
      lateArrivalHours: Number(record.lateArrivalHours) || 0,
      leaveText: record.leaveText || '',
      isCustom: false
    })
  })

  ;(customRecords || []).forEach((record) => {
    const dateKey = toDateKey(record.date)
    if (!dateKey) {
      return
    }
    const existing = recordMap.get(dateKey)
    recordMap.set(dateKey, {
      dateKey,
      displayDate: existing?.displayDate || dateKey,
      clockIn: record.clockIn || '',
      clockOut: record.clockOut || record.time || '',
      // 手动补卡只覆盖上下班时间，原 Excel 的假勤申请仍需保留
      lateArrivalHours: existing?.lateArrivalHours || 0,
      leaveText: existing?.leaveText || '',
      isCustom: true
    })
  })

  return Array.from(recordMap.values()).sort((a, b) => a.dateKey.localeCompare(b.dateKey))
}

/**
 * 生成一天的打卡明细行。
 * 上下班都为空时仍写一行「上班」，否则再导入时这一天会消失。
 * @param {Object} record - 有效记录
 * @param {Set<string>} excludedDates - 已排除的打卡日期
 * @returns {Array<Array>} 0-2 行明细
 */
function buildDetailRows(record, excludedDates) {
  // 旧缓存只有加班晚到小时数、没有原文时，按原格式补一条说明
  const leaveText = record.leaveText
    || (record.lateArrivalHours > 0 ? `加班晚到 ${record.lateArrivalHours}小时` : '')
  const source = record.isCustom ? '手动补卡' : '导入'
  const excluded = excludedDates.has(record.dateKey) ? '是' : ''
  const rows = []

  if (record.clockIn) {
    rows.push([record.displayDate, '上班', record.clockIn, leaveText, source, excluded])
  }
  if (record.clockOut) {
    rows.push([record.displayDate, '下班', record.clockOut, leaveText, source, excluded])
  }
  if (rows.length === 0) {
    rows.push([record.displayDate, '上班', '', leaveText, source, excluded])
  }
  return rows
}

/**
 * 生成「记录配置」Sheet 的行。
 * 日期类配置只保留导出范围内的项，值班周按整周与范围是否有交集保留；
 * 值班规则是全局设置，始终导出。
 * @param {Object} customConfig - 自定义配置
 * @param {string} startKey - 开始日期 YYYY-MM-DD
 * @param {string} endKey - 结束日期 YYYY-MM-DD
 * @returns {Array<Array>} 配置行
 */
function buildConfigRows(customConfig, startKey, endKey) {
  const isInRange = (dateKey) => (!startKey || dateKey >= startKey) && (!endKey || dateKey <= endKey)
  const filterDates = (dates) => (dates || []).filter(isInRange).slice().sort()
  const dutyWeeks = (customConfig.dutyWeekStarts || []).filter((weekStart) => {
    if (!startKey && !endKey) {
      return true
    }
    // 值班周跨月时按 7 天窗口判断，避免月初导出漏掉上周开始的值班周
    const weekEnd = addDays(weekStart, 6)
    return (!endKey || weekStart <= endKey) && (!startKey || weekEnd >= startKey)
  }).slice().sort()

  return [
    ['记录配置'],
    ['配置项', '值'],
    ['自定义工作日', filterDates(customConfig.customWorkdays).join(',')],
    ['排除工作日', filterDates(customConfig.excludedWorkdays).join(',')],
    ['自定义非工作日', filterDates(customConfig.customNonWorkdays).join(',')],
    ['排除打卡记录', filterDates(customConfig.excludedClockRecords).join(',')],
    ['值班周起始日', dutyWeeks.join(',')],
    ['值班规则', customConfig.dutyRules ? JSON.stringify(customConfig.dutyRules) : '']
  ]
}

/**
 * 导出打卡记录为 Excel。
 * 文件结构：概况统计 + 每月一个「YYYY-MM」详情 Sheet + 记录配置。
 * 文件名带实际导出的日期范围，例如 打卡记录_2025-10-01_2025-11-30.xlsx。
 * @param {Object} options
 * @param {Array} options.records - 原始打卡记录
 * @param {Object} [options.customConfig] - 自定义配置（手动补卡、排除日期、工作日三态、值班周、值班规则）
 * @param {string} [options.startDate] - 导出范围开始（YYYY-MM-DD，含）
 * @param {string} [options.endDate] - 导出范围结束（YYYY-MM-DD，含）
 */
export function exportToExcel({ records = [], customConfig = {}, startDate = '', endDate = '' } = {}) {
  console.log('📤 [Excel导出] 开始导出打卡记录，原始记录数:', records.length)

  const effectiveRecords = buildEffectiveRecords(records, customConfig.customClockRecords || [])
  const defaultStart = effectiveRecords[0]?.dateKey || ''
  const defaultEnd = effectiveRecords[effectiveRecords.length - 1]?.dateKey || ''
  const startKey = startDate ? toDateKey(startDate) : defaultStart
  const endKey = endDate ? toDateKey(endDate) : defaultEnd
  // 选中范围覆盖全部记录时按完整备份处理，配置不做裁剪
  const isFullRange = startKey === defaultStart && endKey === defaultEnd

  const rangeRecords = effectiveRecords.filter((record) => (
    (!startKey || record.dateKey >= startKey) && (!endKey || record.dateKey <= endKey)
  ))

  if (rangeRecords.length === 0) {
    alert('所选范围内没有可导出的打卡记录')
    return
  }

  const excludedDates = new Set(customConfig.excludedClockRecords || [])
  const monthSheetRows = new Map()
  const monthDayCounts = new Map()
  let clockInCount = 0
  let clockOutCount = 0
  let missingCount = 0
  let customCount = 0

  rangeRecords.forEach((record) => {
    const rows = buildDetailRows(record, excludedDates)
    const monthKey = record.dateKey.slice(0, 7)
    if (!monthSheetRows.has(monthKey)) {
      monthSheetRows.set(monthKey, [])
      monthDayCounts.set(monthKey, 0)
    }
    monthSheetRows.get(monthKey).push(...rows)
    monthDayCounts.set(monthKey, monthDayCounts.get(monthKey) + 1)

    if (record.clockIn) clockInCount++
    if (record.clockOut) clockOutCount++
    if (!record.clockIn && !record.clockOut) missingCount++
    if (record.isCustom) customCount++
  })

  const detailRowCount = Array.from(monthSheetRows.values())
    .reduce((total, rows) => total + rows.length, 0)

  const overviewData = [
    ['打卡记录概况'],
    ['导出时间', new Date().toLocaleString('zh-CN')],
    ['记录范围', startKey === endKey ? startKey : `${startKey} 至 ${endKey}`],
    ['记录天数', rangeRecords.length],
    ['上班打卡记录数', clockInCount],
    ['下班打卡记录数', clockOutCount],
    ['缺卡记录数', missingCount],
    ['手动补卡记录数', customCount],
    ['打卡明细行数', detailRowCount],
    [],
    ['月份', '记录天数', '明细行数'],
    ...Array.from(monthSheetRows.keys()).sort().map((monthKey) => [
      monthKey,
      monthDayCounts.get(monthKey),
      monthSheetRows.get(monthKey).length
    ])
  ]

  const workbook = XLSX.utils.book_new()
  const overviewSheet = XLSX.utils.aoa_to_sheet(overviewData)
  overviewSheet['!cols'] = [{ wch: 18 }, { wch: 32 }]
  XLSX.utils.book_append_sheet(workbook, overviewSheet, '概况统计')

  Array.from(monthSheetRows.keys()).sort().forEach((monthKey) => {
    const detailSheet = XLSX.utils.aoa_to_sheet([DETAIL_HEADERS, ...monthSheetRows.get(monthKey)])
    detailSheet['!cols'] = [{ wch: 22 }, { wch: 10 }, { wch: 16 }, { wch: 40 }, { wch: 12 }, { wch: 10 }]
    XLSX.utils.book_append_sheet(workbook, detailSheet, monthKey)
  })

  const configSheet = XLSX.utils.aoa_to_sheet(buildConfigRows(
    customConfig,
    // 全量导出时保留所有工作日/值班周设置，包括还没有打卡记录的日期（如提前标记的调休补班）；
    // 只选部分范围时才按范围裁剪，避免把其他月份的设置带进局部备份
    isFullRange ? '' : startKey,
    isFullRange ? '' : endKey
  ))
  configSheet['!cols'] = [{ wch: 18 }, { wch: 80 }]
  XLSX.utils.book_append_sheet(workbook, configSheet, '记录配置')

  const rangeLabel = startKey === endKey ? startKey : `${startKey}_${endKey}`
  const finalFilename = `打卡记录_${rangeLabel}.xlsx`
  XLSX.writeFile(workbook, finalFilename)

  console.log('✅ [Excel导出] 导出完成:', finalFilename, '记录天数:', rangeRecords.length)
}

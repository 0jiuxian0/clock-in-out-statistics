import * as XLSX from 'xlsx'
import { parseTime } from './overtimeCalculator.js'

/**
 * 判断一个 Sheet 是否是打卡详情表。
 * 导出文件会按月份拆成多个详情 Sheet，因此不能只读固定下标的 Sheet；
 * 以表头是否同时包含「日期」和「打卡类型」识别，兼容两种企微模板与本工具导出格式。
 * @param {Array} rows - Sheet 行数据
 * @returns {boolean}
 */
function looksLikeDetailSheet(rows) {
  if (!Array.isArray(rows)) {
    return false
  }
  return rows.slice(0, 10).some((row) => {
    if (!Array.isArray(row)) {
      return false
    }
    const rowText = row.map((cell) => String(cell || '')).join('')
    return rowText.includes('日期') && (rowText.includes('打卡类型') || rowText.includes('类型'))
  })
}

/** 记录配置 Sheet 的「配置项」与 customConfig 字段的对应关系 */
const CONFIG_FIELD_MAP = {
  自定义工作日: 'customWorkdays',
  排除工作日: 'excludedWorkdays',
  自定义非工作日: 'customNonWorkdays',
  排除打卡记录: 'excludedClockRecords',
  值班周起始日: 'dutyWeekStarts'
}

/**
 * 解析「记录配置」Sheet。
 * 日期类配置为逗号分隔的 YYYY-MM-DD；值班规则为 JSON 文本。
 * @param {Array} rows - 配置 Sheet 行数据
 * @returns {Object} 可直接并入 customConfig 的配置对象
 */
function parseConfigRows(rows) {
  const config = {}
  if (!Array.isArray(rows)) {
    return config
  }

  const valueMap = new Map()
  rows.forEach((row) => {
    if (!Array.isArray(row) || row.length < 2) {
      return
    }
    const key = String(row[0] || '').trim()
    if (key && key !== '配置项') {
      valueMap.set(key, row[1])
    }
  })

  Object.entries(CONFIG_FIELD_MAP).forEach(([label, field]) => {
    config[field] = String(valueMap.get(label) || '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
  })

  const dutyRulesText = String(valueMap.get('值班规则') || '').trim()
  if (dutyRulesText) {
    try {
      config.dutyRules = JSON.parse(dutyRulesText)
    } catch (error) {
      console.warn('⚠️ [Excel解析] 值班规则格式不正确，已忽略:', error.message)
    }
  }

  return config
}

/**
 * 解析Excel文件
 * @param {File} file - Excel文件
 * @returns {Promise<Object>} { overview: 第一个Sheet, details: 所有打卡详情Sheet, config: 记录配置或null }
 */
export function parseExcel(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()

    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target.result)
        const workbook = XLSX.read(data, { type: 'array' })

        const sheets = workbook.SheetNames.map((name) => ({
          name,
          rows: XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1 })
        }))
        // 按内容识别详情 Sheet，支持按月份拆分导出以及企微原始文件
        const details = sheets.filter(({ rows }) => looksLikeDetailSheet(rows)).map(({ rows }) => rows)
        if (details.length === 0) {
          reject(new Error('Excel中未找到打卡详情数据'))
          return
        }

        const configSheet = sheets.find(({ name }) => name === '记录配置')
        resolve({
          overview: sheets[0]?.rows || [],
          details,
          config: configSheet ? parseConfigRows(configSheet.rows) : null
        })
      } catch (error) {
        reject(new Error('Excel文件解析失败: ' + error.message))
      }
    }

    reader.onerror = () => {
      reject(new Error('文件读取失败'))
    }

    reader.readAsArrayBuffer(file)
  })
}

/**
 * 解析所有打卡详情 Sheet 并合并为记录列表。
 * 不同月份分表不会产生重复日期；若同一日期出现在多张表，交由 App 的 mergeRecords 去重。
 * @param {Array<Array>} detailSheets - 各详情 Sheet 的行数据
 * @returns {Array} 打卡记录
 */
export function parseDetailSheets(detailSheets = []) {
  return detailSheets.flatMap((rows) => parseDetailData(rows))
}

/**
 * 检测Excel格式类型
 * @param {Array} data - Excel数据
 * @returns {Object} 格式信息 { format: 'format1'|'format2', headerRow: number, dataStartRow: number }
 */
function detectFormat(data) {
  if (!data || data.length === 0) {
    return { format: 'format1', headerRow: 0, dataStartRow: 1 }
  }
  
  // 检查第一行是否包含标题（格式2的特征）
  const firstRow = data[0]
  const firstRowStr = firstRow ? firstRow.map(cell => String(cell || '')).join('') : ''
  
  // 格式2：第一行包含"打卡详情"或"概况统计"
  if (firstRowStr.includes('打卡详情') || firstRowStr.includes('概况统计')) {
    console.log('📊 [Excel解析] 检测到格式2（Excel源文件格式）')
    
    // 查找表头行（包含"日期"和"打卡类型"的行）
    let headerRow = -1
    for (let i = 0; i < Math.min(10, data.length); i++) {
      const row = data[i]
      if (!row || row.length === 0) continue
      const rowStr = row.map(cell => String(cell || '')).join('')
      // 检查是否包含"日期"和"打卡类型"（或"类型"）
      if (rowStr.includes('日期') && (rowStr.includes('打卡类型') || rowStr.includes('类型'))) {
        headerRow = i
        break
      }
    }
    
    if (headerRow === -1) {
      console.warn('⚠️ [Excel解析] 无法找到表头行，使用默认位置')
      headerRow = 2 // 格式2默认表头在第3行（索引2）
    }
    
    // 数据起始行：表头行 + 2（跳过表头行和可能的空行）
    // 对于详情sheet，表头后通常有一个空行，所以+2
    let dataStartRow = headerRow + 2
    
    // 检查表头行+1是否是空行，如果不是，则数据从表头行+1开始
    const nextRow = data[headerRow + 1]
    if (nextRow && nextRow.length > 0 && !nextRow.every(cell => !cell || String(cell).trim() === '')) {
      // 下一行不是空行，数据从表头行+1开始
      dataStartRow = headerRow + 1
    }
    
    return { format: 'format2', headerRow, dataStartRow }
  } else {
    console.log('📊 [Excel解析] 检测到格式1（智能表格导出格式）')
    return { format: 'format1', headerRow: 0, dataStartRow: 1 }
  }
}

/**
 * 从「假勤申请」文本中提取「加班晚到」审批小时数。
 * 例：加班晚到（技术部）0.5小时（11/17 09:00 - 11/17 09:30）
 * 同一个单元格可能包含多条审批，因此使用全局匹配；返回原文用于去重。
 * @param {string} leaveText - 假勤申请原文
 * @returns {Array<{ text: string, hours: number }>}
 */
function extractLateArrivalEntries(leaveText) {
  if (!leaveText) {
    return []
  }

  const entries = []
  const pattern = /加班晚到[^0-9]*([0-9]+(?:\.[0-9]+)?)\s*小时/g
  let match = pattern.exec(leaveText)
  while (match) {
    entries.push({ text: match[0], hours: Number(match[1]) })
    match = pattern.exec(leaveText)
  }
  return entries
}

/**
 * 解析打卡详情数据
 * @param {Array} detailData - 打卡详情原始数据
 * @returns {Array} 解析后的打卡记录
 */
export function parseDetailData(detailData) {
  console.log('📊 [Excel解析] 开始解析打卡详情数据')
  console.log('📊 [Excel解析] 数据行数:', detailData ? detailData.length : 0)
  
  if (!detailData || detailData.length < 2) {
    console.warn('⚠️ [Excel解析] 数据为空或格式不正确')
    return []
  }
  
  // 检测格式
  const formatInfo = detectFormat(detailData)
  console.log('📊 [Excel解析] 格式信息:', formatInfo)
  
  const headers = detailData[formatInfo.headerRow]
  if (!headers || headers.length === 0) {
    console.error('❌ [Excel解析] 表头行为空')
    throw new Error('Excel格式不正确，无法找到表头')
  }
  
  console.log('📊 [Excel解析] 表头:', headers)

  const dateIndex = headers.findIndex(h => {
    if (!h) return false
    const hStr = String(h).trim()
    return hStr.includes('日期') || hStr === '日期' || hStr === '时间'
  })
  const typeIndex = headers.findIndex(h => {
    if (!h) return false
    const hStr = String(h).trim()
    return hStr.includes('打卡类型') || hStr === '打卡类型' || hStr.includes('类型')
  })
  // 优先查找"实际打卡时间"，避免匹配到"应打卡时间"
  // Excel中有两列：应打卡时间（都是18:30）和实际打卡时间（真正的下班时间）
  let timeIndex = headers.findIndex(h => {
    if (!h) return false
    const hStr = String(h).trim()
    // 精确匹配"实际打卡时间"
    return hStr === '实际打卡时间'
  })
  
  // 如果找不到精确匹配，尝试包含"实际打卡时间"的列
  if (timeIndex === -1) {
    timeIndex = headers.findIndex(h => {
      if (!h) return false
      const hStr = String(h).trim()
      return hStr.includes('实际打卡时间')
    })
  }
  
  // 如果还是找不到，尝试其他包含"打卡时间"的列，但排除"应打卡时间"
  if (timeIndex === -1) {
    timeIndex = headers.findIndex(h => {
      if (!h) return false
      const hStr = String(h).trim()
      // 排除"应打卡时间"，只匹配其他包含"打卡时间"的列
      return hStr.includes('打卡时间') && 
             !hStr.includes('应打卡时间') && 
             hStr !== '应打卡时间'
    })
  }
  
  // 「假勤申请」列用于读取「加班晚到」审批；旧模板没有该列时不影响打卡解析
  const leaveIndex = headers.findIndex(h => {
    if (!h) return false
    return String(h).trim().includes('假勤申请')
  })

  console.log('📊 [Excel解析] 列索引 - 日期:', dateIndex, '打卡类型:', typeIndex, '实际打卡时间:', timeIndex, '假勤申请:', leaveIndex)
  if (timeIndex !== -1) {
    console.log('📊 [Excel解析] 实际打卡时间列名:', headers[timeIndex])
  }
  
  if (dateIndex === -1 || typeIndex === -1 || timeIndex === -1) {
    console.error('❌ [Excel解析] 缺少必要的列')
    throw new Error('Excel格式不正确，缺少必要的列')
  }
  
  // 解析数据行，按日期聚合上班/下班
  const dateMap = new Map()
  // 每日「加班晚到」审批：date -> Map<审批原文, 小时数>，同一天上下班两行的重复审批只计一次
  const lateArrivalMap = new Map()
  // 每日「假勤申请」原文：date -> Set<原文>，保留年假/事假/病假等全部类型，供导出原样写回
  const leaveTextMap = new Map()
  let processedCount = 0
  let skippedCount = 0

  const normalizeExcelTime = (value) => {
    if (value === null || value === undefined || value === '') {
      return ''
    }
    const text = String(value).trim()
    if (/^\d+(\.\d+)?$/.test(text)) {
      const serial = parseFloat(text)
      const totalMinutes = Math.round(serial * 24 * 60)
      const hours = Math.floor(totalMinutes / 60) % 24
      const minutes = totalMinutes % 60
      return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
    }
    // 跨天打卡（如“次日00:02”）必须保留“次日”前缀，否则会被截断成“次日00:”
    const nextDayMatch = text.match(/^次日\s*(\d{1,2}:\d{2})/)
    if (nextDayMatch) {
      return `次日${nextDayMatch[1]}`
    }
    return text.length >= 5 ? text.substring(0, 5) : text
  }

  const collectLateArrival = (date, leaveText) => {
    const entries = extractLateArrivalEntries(leaveText)
    if (entries.length === 0) {
      return
    }
    const dateKey = String(date)
    if (!lateArrivalMap.has(dateKey)) {
      lateArrivalMap.set(dateKey, new Map())
    }
    const dayEntries = lateArrivalMap.get(dateKey)
    entries.forEach(({ text, hours }) => {
      dayEntries.set(text, hours)
    })
  }

  /**
   * 保存当天「假勤申请」原文。
   * 上下班两行通常写的是同一条审批，按原文去重，避免导出后重复。
   */
  const collectLeaveText = (date, leaveText) => {
    if (!leaveText) {
      return
    }
    const dateKey = String(date)
    if (!leaveTextMap.has(dateKey)) {
      leaveTextMap.set(dateKey, new Set())
    }
    leaveTextMap.get(dateKey).add(leaveText)
  }

  const upsertDailyRecord = (date, patch) => {
    const dateKey = String(date)
    if (!dateMap.has(dateKey)) {
      dateMap.set(dateKey, {
        date: dateKey,
        clockIn: '',
        clockOut: ''
      })
    }
    const current = dateMap.get(dateKey)
    if ('clockIn' in patch) {
      if (patch.clockIn) {
        const currentIn = parseTime(current.clockIn)
        const incomingIn = parseTime(patch.clockIn)
        // 同一文件内重复行：保留更早的有效时间，异常值允许被覆盖
        if (!current.clockIn || (incomingIn !== null && (currentIn === null || incomingIn < currentIn))) {
          current.clockIn = patch.clockIn
        }
      } else if (!current.clockIn) {
        current.clockIn = ''
      }
    }
    if ('clockOut' in patch) {
      if (patch.clockOut) {
        const currentOut = parseTime(current.clockOut)
        const incomingOut = parseTime(patch.clockOut)
        if (!current.clockOut || (incomingOut !== null && (currentOut === null || incomingOut > currentOut))) {
          current.clockOut = patch.clockOut
        }
      } else if (!current.clockOut) {
        current.clockOut = ''
      }
    }
    current.time = current.clockOut
  }

  for (let i = formatInfo.dataStartRow; i < detailData.length; i++) {
    const row = detailData[i]
    if (!row || row.length === 0) continue

    if (row.every(cell => !cell || String(cell).trim() === '')) continue

    const date = row[dateIndex]
    const type = String(row[typeIndex] || '').trim()
    const time = normalizeExcelTime(row[timeIndex])
    const leaveText = leaveIndex === -1 ? '' : String(row[leaveIndex] || '').trim()

    if (!date) {
      skippedCount++
      continue
    }

    if (leaveText) {
      collectLateArrival(date, leaveText)
      collectLeaveText(date, leaveText)
    }

    const isClockIn = type.includes('上班') || type === '上班'
    const isClockOut = type.includes('下班') || type === '下班'

    if (isClockIn) {
      upsertDailyRecord(date, { clockIn: time || '' })
      processedCount++
    } else if (isClockOut) {
      upsertDailyRecord(date, { clockOut: time || '' })
      processedCount++
    } else {
      skippedCount++
    }
  }

  // 汇总每日「加班晚到」审批小时数；仅用于月合计扣减，不影响当天毛加班时长
  const records = Array.from(dateMap.values()).map((record) => {
    const dateKey = String(record.date)
    const dayEntries = lateArrivalMap.get(dateKey)
    const lateArrivalHours = dayEntries
      ? Array.from(dayEntries.values()).reduce((sum, hours) => sum + hours, 0)
      : 0
    const dayLeaveTexts = leaveTextMap.get(dateKey)
    return {
      ...record,
      lateArrivalHours,
      // 保留「假勤申请」全部原文（年假/事假/病假等），导出时原样写回
      leaveText: dayLeaveTexts ? Array.from(dayLeaveTexts).join('\n') : ''
    }
  })

  console.log(`✅ [Excel解析] 解析完成 - 处理了 ${processedCount} 条打卡记录，跳过 ${skippedCount} 条`)
  console.log('📊 [Excel解析] 前3条记录详情:', records.slice(0, 3))

  return records
}


import { isHoliday, formatDate } from './holidays.js'

/**
 * 获取指定月份的所有工作日
 * @param {number} year - 年份
 * @param {number} month - 月份 (1-12)
 * @param {Object} customConfig - 自定义配置对象
 * @returns {Array} 工作日日期数组
 */
export function getWorkdaysInMonth(year, month, customConfig = {}) {
  const workdays = []
  const firstDay = new Date(year, month - 1, 1)
  const lastDay = new Date(year, month, 0)
  
  const customWorkdays = customConfig.customWorkdays || []
  const excludedWorkdays = customConfig.excludedWorkdays || []
  const customNonWorkdays = customConfig.customNonWorkdays || []
  
  for (let day = 1; day <= lastDay.getDate(); day++) {
    const date = new Date(year, month - 1, day)
    const dayOfWeek = date.getDay()
    const dateStr = formatDate(date)

    if (customNonWorkdays.includes(dateStr)) {
      continue
    }
    
    // 检查是否是用户自定义的工作日（如调休的周六日）
    if (customWorkdays.includes(dateStr)) {
      workdays.push(dateStr)
      continue
    }
    
    // 排除周末（周六=6, 周日=0）
    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
      // 排除节假日
      if (!isHoliday(date, [])) {
        // 排除用户手动排除的工作日
        if (!excludedWorkdays.includes(dateStr)) {
          workdays.push(dateStr)
        }
      }
    }
  }
  
  return workdays
}

/**
 * 判断是否为默认工作日（周一至周五且非法定节假日）
 * @param {Date} date
 * @returns {boolean}
 */
export function isDefaultWorkday(date) {
  const dayOfWeek = date.getDay()
  if (dayOfWeek === 0 || dayOfWeek === 6) {
    return false
  }
  return !isHoliday(date, [])
}

const WORKDAY_STATE_CYCLE = ['workday', 'non-workday', 'excluded']

/**
 * 获取日期当前工作日状态
 * @param {string} dateStr - YYYY-MM-DD
 * @param {Object} customConfig
 * @returns {'workday'|'non-workday'|'excluded'}
 */
export function getWorkdayState(dateStr, customConfig = {}) {
  const customWorkdays = customConfig.customWorkdays || []
  const excludedWorkdays = customConfig.excludedWorkdays || []
  const customNonWorkdays = customConfig.customNonWorkdays || []

  if (excludedWorkdays.includes(dateStr)) {
    return 'excluded'
  }
  if (customWorkdays.includes(dateStr)) {
    return 'workday'
  }
  if (customNonWorkdays.includes(dateStr)) {
    return 'non-workday'
  }

  const date = parseDate(dateStr)
  if (!date) {
    return 'non-workday'
  }
  return isDefaultWorkday(date) ? 'workday' : 'non-workday'
}

/**
 * 获取下一个工作日状态（循环）
 */
export function getNextWorkdayState(currentState) {
  const index = WORKDAY_STATE_CYCLE.indexOf(currentState)
  const safeIndex = index === -1 ? 0 : index
  return WORKDAY_STATE_CYCLE[(safeIndex + 1) % WORKDAY_STATE_CYCLE.length]
}

/**
 * 应用指定工作日状态，返回更新后的 customConfig 字段
 */
export function applyWorkdayState(dateStr, state, customConfig = {}) {
  const date = parseDate(dateStr)
  const defaultWorkday = date ? isDefaultWorkday(date) : false

  const customWorkdays = (customConfig.customWorkdays || []).filter((d) => d !== dateStr)
  const excludedWorkdays = (customConfig.excludedWorkdays || []).filter((d) => d !== dateStr)
  const customNonWorkdays = (customConfig.customNonWorkdays || []).filter((d) => d !== dateStr)

  if (state === 'workday' && !defaultWorkday) {
    customWorkdays.push(dateStr)
  } else if (state === 'non-workday' && defaultWorkday) {
    customNonWorkdays.push(dateStr)
  } else if (state === 'excluded') {
    excludedWorkdays.push(dateStr)
  }

  return {
    ...customConfig,
    customWorkdays,
    excludedWorkdays,
    customNonWorkdays
  }
}

/**
 * 判断指定日期是否为工作日（含调休、排除、节假日逻辑）
 * @param {string} dateStr - YYYY-MM-DD
 * @param {Object} customConfig
 * @returns {boolean}
 */
export function isWorkday(dateStr, customConfig = {}) {
  if (!dateStr) {
    return false
  }

  const date = parseDate(dateStr)
  if (!date) {
    return false
  }

  const year = date.getFullYear()
  const month = date.getMonth() + 1
  const workdays = getWorkdaysInMonth(year, month, customConfig)
  return workdays.includes(dateStr)
}

/**
 * 计算当月已上班天数
 * @param {Array} clockRecords - 打卡记录数组
 * @param {number} year - 年份
 * @param {number} month - 月份
 * @returns {number} 已上班天数
 */
export function getWorkedDays(clockRecords, year, month) {
  const workedDates = new Set()
  
  clockRecords.forEach(record => {
    if (record.date) {
      const date = parseDate(record.date)
      if (date && date.getFullYear() === year && date.getMonth() + 1 === month) {
        workedDates.add(formatDate(date))
      }
    }
  })
  
  return workedDates.size
}

/**
 * 计算当月剩余工作日（排除已过去的工作日）
 * @param {number} year - 年份
 * @param {number} month - 月份
 * @param {number} workedDays - 已上班天数
 * @param {Object} customConfig - 自定义配置对象
 * @returns {number} 剩余工作日
 */
export function getRemainingWorkdays(year, month, workedDays, customConfig = {}) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const todayStr = formatDate(today)
  
  // 获取该月所有工作日
  const allWorkdays = getWorkdaysInMonth(year, month, customConfig)
  
  // 过滤出未来的工作日（包括今天）
  const futureWorkdays = allWorkdays.filter(dateStr => {
    return dateStr >= todayStr
  })
  
  // 剩余工作日 = 未来工作日总数（包括今天）
  // 这个值表示从今天开始到月底还有多少个工作日
  return futureWorkdays.length
}

/**
 * 获取指定月份的所有工作日数量（不排除已过去的）
 * @param {number} year - 年份
 * @param {number} month - 月份
 * @param {Object} customConfig - 自定义配置对象
 * @returns {number} 工作日总数
 */
export function getTotalWorkdaysInMonth(year, month, customConfig = {}) {
  return getWorkdaysInMonth(year, month, customConfig).length
}

/**
 * 解析日期字符串
 * @param {string} dateStr - 日期字符串，可能是 "2025年9月30日 星期二" 或 "2025/11/28 星期五" 格式
 * @returns {Date|null}
 */
export function parseDate(dateStr) {
  if (!dateStr) return null
  
  // 处理 "2025年9月30日 星期二" 格式
  const match1 = dateStr.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/)
  if (match1) {
    const year = parseInt(match1[1])
    const month = parseInt(match1[2])
    const day = parseInt(match1[3])
    return new Date(year, month - 1, day)
  }
  
  // 处理 "2025/11/28 星期五" 格式
  const match2 = dateStr.match(/(\d{4})\/(\d{1,2})\/(\d{1,2})/)
  if (match2) {
    const year = parseInt(match2[1])
    const month = parseInt(match2[2])
    const day = parseInt(match2[3])
    return new Date(year, month - 1, day)
  }
  
  // 处理标准日期格式
  const date = new Date(dateStr)
  if (!isNaN(date.getTime())) {
    return date
  }
  
  return null
}


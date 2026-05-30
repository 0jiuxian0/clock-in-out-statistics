import { formatDate } from './holidays.js'

/**
 * 获取日期所在周的周一（YYYY-MM-DD）
 * @param {Date|string} date - Date 对象或 YYYY-MM-DD 字符串
 * @returns {string}
 */
export function getWeekStartMonday(date) {
  const d = typeof date === 'string'
    ? new Date(date + 'T00:00:00')
    : new Date(date.getFullYear(), date.getMonth(), date.getDate())

  const dayOfWeek = d.getDay()
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek
  d.setDate(d.getDate() + diffToMonday)

  return formatDate(d)
}

/**
 * 判断日期是否属于用户标记的值班周
 * @param {string} dateStr - YYYY-MM-DD
 * @param {string[]} dutyWeekStarts - 各值班周周一日期
 * @returns {boolean}
 */
export function isDutyWeek(dateStr, dutyWeekStarts = []) {
  if (!dateStr || !dutyWeekStarts.length) {
    return false
  }
  return dutyWeekStarts.includes(getWeekStartMonday(dateStr))
}

/**
 * 获取月份日历视图涉及的所有周（含跨月补格，周一为周起始）
 * @param {number} year
 * @param {number} month - 1-12
 * @returns {Array<{ start: string, end: string, label: string }>}
 */
export function getWeeksInMonth(year, month) {
  const firstDay = new Date(year, month - 1, 1)
  const lastDay = new Date(year, month, 0)
  const firstDayOfWeek = (firstDay.getDay() + 6) % 7

  const calendarDates = []

  const prevMonth = month === 1 ? 12 : month - 1
  const prevYear = month === 1 ? year - 1 : year
  const prevMonthLastDay = new Date(prevYear, prevMonth, 0).getDate()

  for (let i = firstDayOfWeek - 1; i >= 0; i--) {
    calendarDates.push(new Date(prevYear, prevMonth - 1, prevMonthLastDay - i))
  }

  for (let day = 1; day <= lastDay.getDate(); day++) {
    calendarDates.push(new Date(year, month - 1, day))
  }

  const remaining = 42 - calendarDates.length
  for (let day = 1; day <= remaining; day++) {
    calendarDates.push(new Date(year, month, day))
  }

  const weekMap = new Map()

  calendarDates.forEach((date) => {
    const start = getWeekStartMonday(date)
    if (!weekMap.has(start)) {
      weekMap.set(start, { start, end: start })
    }
    const end = formatDate(date)
    if (end > weekMap.get(start).end) {
      weekMap.get(start).end = end
    }
  })

  return Array.from(weekMap.values())
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((week) => ({
      ...week,
      label: formatWeekLabel(week.start, week.end)
    }))
}

function formatWeekLabel(start, end) {
  const startDate = new Date(start + 'T00:00:00')
  const endDate = new Date(end + 'T00:00:00')
  return `${startDate.getMonth() + 1}/${startDate.getDate()} – ${endDate.getMonth() + 1}/${endDate.getDate()}`
}

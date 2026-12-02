import { shallowReactive } from 'vue'

// 官方日历与用户手动设置分开存放；加载成功后日历视图会自动刷新。
const annualCalendars = shallowReactive({})

/** 校验日期属于请求年份、格式有效，且放假与补班互不冲突。 */
function validateAnnualCalendar(data, year) {
  const isDateInYear = (value) => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !value.startsWith(`${year}-`)) {
      return false
    }
    const date = new Date(`${value}T00:00:00Z`)
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  }

  if (!Array.isArray(data?.holidays) || !Array.isArray(data?.makeupWorkdays)) return null
  if (!data.holidays.every(isDateInYear) || !data.makeupWorkdays.every(isDateInYear)) return null
  const holidays = new Set(data.holidays)
  return data.makeupWorkdays.some((day) => holidays.has(day)) ? null : data
}

/** 获取年度数据；请求失败、超时或数据无效时交给后续来源兜底。 */
async function fetchAnnualCalendar(url, year) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 4000)
  try {
    const response = await fetch(url, { cache: 'no-cache', signal: controller.signal })
    return response.ok ? validateAnnualCalendar(await response.json(), year) : null
  } catch {
    return null
  } finally {
    clearTimeout(timeout)
  }
}

/** 每次打开页面按需检查各年份；在线文件不可用时，依次尝试本地缓存和随站点发布的数据。 */
export async function loadAnnualCalendar(year) {
  if (!Number.isInteger(year) || year < 1000 || year > 9999 || annualCalendars[year]) return false
  annualCalendars[year] = { status: 'loading' }

  const cacheKey = `workday-calendar:${year}`
  const remoteBaseUrl = import.meta.env?.VITE_WORKDAY_CALENDAR_BASE_URL
  const bundledUrl = `${import.meta.env?.BASE_URL ?? '/'}workday-calendars/${year}.json`
  const sourceUrl = remoteBaseUrl ? `${remoteBaseUrl}/${year}.json` : bundledUrl
  let data = await fetchAnnualCalendar(sourceUrl, year)
  if (!data) {
    try {
      data = validateAnnualCalendar(JSON.parse(localStorage.getItem(cacheKey)), year)
    } catch {
      // 缓存损坏或浏览器禁用存储时，仍可以读取站点附带的文件。
    }
  }
  if (!data && remoteBaseUrl) data = await fetchAnnualCalendar(bundledUrl, year)

  if (!data) {
    annualCalendars[year] = { status: 'unavailable' }
    return false
  }

  try {
    localStorage.setItem(cacheKey, JSON.stringify(data))
  } catch {
    // 浏览器禁用存储时，仍在本次打开期间使用已获取的数据。
  }
  annualCalendars[year] = {
    status: 'ready',
    holidays: new Set(data.holidays),
    makeupWorkdays: new Set(data.makeupWorkdays)
  }
  return true
}

/** 返回工作日设置所需的年度数据加载状态。 */
export function getAnnualCalendarStatus(year) {
  return annualCalendars[year]?.status ?? 'loading'
}

/** 只返回官方放假或补班的例外，普通日期交给默认周历判断。 */
export function getHolidayOverride(dateStr) {
  const calendar = annualCalendars[dateStr.slice(0, 4)]
  if (calendar?.holidays?.has(dateStr)) return 'holiday'
  if (calendar?.makeupWorkdays?.has(dateStr)) return 'makeup-workday'
  return null
}

/**
 * 格式化日期为 YYYY-MM-DD
 */
export function formatDate(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}


export const DEFAULT_DUTY_RULES = {
  thresholdNormal: '21:00',
  thresholdDutyWeek: '20:00',
  overtimeStart: '19:00',
  roundUnit: 0.5,
  subsidyMinHours: 22,
  subsidyCap: 2500,
  tiers: [
    { min: 22, max: 32, rate: 15 },
    { min: 32, max: 42, rate: 20 },
    { min: 42, max: 60, rate: 23 },
    { min: 60, max: null, rate: 25 }
  ],
  nonWorkdayBreaks: [
    { start: '12:00', end: '13:30' },
    { start: '18:00', end: '19:00' }
  ]
}

const TIME_PATTERN = /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/

function cloneDefaultRules() {
  return JSON.parse(JSON.stringify(DEFAULT_DUTY_RULES))
}

function isValidTime(value) {
  return typeof value === 'string' && TIME_PATTERN.test(value.trim())
}

/**
 * @param {Object|null|undefined} customConfig
 * @returns {Object}
 */
export function getDutyRules(customConfig = {}) {
  const userRules = customConfig?.dutyRules
  if (!userRules) {
    return cloneDefaultRules()
  }

  return {
    ...cloneDefaultRules(),
    ...userRules,
    tiers: Array.isArray(userRules.tiers) && userRules.tiers.length > 0
      ? userRules.tiers.map((tier) => ({ ...tier }))
      : cloneDefaultRules().tiers,
    nonWorkdayBreaks: Array.isArray(userRules.nonWorkdayBreaks) && userRules.nonWorkdayBreaks.length > 0
      ? userRules.nonWorkdayBreaks.map((item) => ({ ...item }))
      : cloneDefaultRules().nonWorkdayBreaks
  }
}

export function resetDutyRules() {
  return cloneDefaultRules()
}

/**
 * @param {Object} rules
 * @returns {{ valid: boolean, message: string }}
 */
export function validateDutyRules(rules) {
  if (!rules) {
    return { valid: false, message: '规则不能为空' }
  }

  const timeFields = [
    ['thresholdNormal', '非值班周有效门槛'],
    ['thresholdDutyWeek', '值班周有效门槛'],
    ['overtimeStart', '工作日起算点']
  ]

  for (const [field, label] of timeFields) {
    if (!isValidTime(rules[field])) {
      return { valid: false, message: `${label}格式不正确，请使用 HH:MM` }
    }
  }

  if (typeof rules.roundUnit !== 'number' || rules.roundUnit <= 0) {
    return { valid: false, message: '取整单位必须大于 0' }
  }

  if (typeof rules.subsidyMinHours !== 'number' || rules.subsidyMinHours < 0) {
    return { valid: false, message: '补贴门槛不能小于 0' }
  }

  if (typeof rules.subsidyCap !== 'number' || rules.subsidyCap < 0) {
    return { valid: false, message: '补贴封顶不能小于 0' }
  }

  if (!Array.isArray(rules.nonWorkdayBreaks) || rules.nonWorkdayBreaks.length === 0) {
    return { valid: false, message: '请至少配置一个非工作日休息时段' }
  }

  for (const item of rules.nonWorkdayBreaks) {
    if (!isValidTime(item.start) || !isValidTime(item.end)) {
      return { valid: false, message: '非工作日休息时段格式不正确' }
    }
  }

  if (!Array.isArray(rules.tiers) || rules.tiers.length === 0) {
    return { valid: false, message: '请至少配置一个补贴档位' }
  }

  for (const tier of rules.tiers) {
    if (typeof tier.min !== 'number' || tier.min < 0) {
      return { valid: false, message: '补贴档位下限无效' }
    }
    if (tier.max !== null && (typeof tier.max !== 'number' || tier.max <= tier.min)) {
      return { valid: false, message: '补贴档位上限必须大于下限' }
    }
    if (typeof tier.rate !== 'number' || tier.rate < 0) {
      return { valid: false, message: '补贴单价不能小于 0' }
    }
  }

  return { valid: true, message: '' }
}

/**
 * 将 HH:MM 转为小时数
 * @param {string} timeStr
 * @returns {number|null}
 */
export function parseRuleTime(timeStr) {
  if (!timeStr || !isValidTime(timeStr)) {
    return null
  }
  const [hours, minutes] = timeStr.split(':').map(Number)
  return hours + minutes / 60
}

import { getDutyRules } from './dutyRules.js'

/**
 * 计算值班补贴金额
 * @param {number} totalHours - 总值班时长（小时）
 * @param {Object|null} rules - dutyRules 配置
 * @returns {Object}
 */
export function calculateSubsidy(totalHours, rules = null) {
  const effectiveRules = rules || getDutyRules({})
  const minHours = effectiveRules.subsidyMinHours ?? 22
  const cap = effectiveRules.subsidyCap ?? 2500
  const tiers = effectiveRules.tiers || []

  if (totalHours < minHours) {
    return {
      eligible: false,
      totalHours,
      subsidyAmount: 0,
      rate: 0,
      message: `未达到${minHours}小时补贴门槛`
    }
  }

  const matchedTier = tiers.find((tier) => {
    const max = tier.max === null ? Infinity : tier.max
    return totalHours >= tier.min && totalHours < max
  })

  const rate = matchedTier ? matchedTier.rate : 0
  let subsidyAmount = totalHours * rate
  if (subsidyAmount > cap) {
    subsidyAmount = cap
  }

  return {
    eligible: true,
    totalHours,
    subsidyAmount,
    rate,
    message: rate > 0 ? `当前补贴标准: ${rate}元/小时` : '未匹配到补贴档位'
  }
}

/**
 * 获取补贴档位信息
 * @param {Object|null} rules
 * @returns {Array}
 */
export function getSubsidyTiers(rules = null) {
  const effectiveRules = rules || getDutyRules({})
  const minHours = effectiveRules.subsidyMinHours ?? 22
  const tiers = effectiveRules.tiers || []

  const result = [
    { min: 0, max: minHours, rate: 0, label: '未达到补贴门槛' }
  ]

  tiers.forEach((tier) => {
    result.push({
      min: tier.min,
      max: tier.max === null ? Infinity : tier.max,
      rate: tier.rate,
      label: tier.max === null
        ? `${tier.rate}元/小时（封顶${effectiveRules.subsidyCap ?? 2500}元）`
        : `${tier.rate}元/小时`
    })
  })

  return result
}

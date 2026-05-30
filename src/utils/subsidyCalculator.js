/**
 * 计算加班补贴金额
 * @param {number} totalHours - 总加班时长（小时）
 * @returns {Object} 包含补贴金额和详细信息
 */
export function calculateSubsidy(totalHours) {
  if (totalHours < 22) {
    return {
      eligible: false,
      totalHours: totalHours,
      subsidyAmount: 0,
      rate: 0,
      message: '未达到22小时补贴门槛'
    }
  }
  
  let rate = 0
  let subsidyAmount = 0
  
  if (totalHours >= 22 && totalHours < 32) {
    rate = 15
    subsidyAmount = totalHours * rate
  } else if (totalHours >= 32 && totalHours < 42) {
    rate = 20
    subsidyAmount = totalHours * rate
  } else if (totalHours >= 42 && totalHours < 60) {
    rate = 23
    subsidyAmount = totalHours * rate
  } else if (totalHours >= 60) {
    rate = 25
    subsidyAmount = totalHours * rate
    // 封顶2500元
    if (subsidyAmount > 2500) {
      subsidyAmount = 2500
    }
  }
  
  return {
    eligible: true,
    totalHours: totalHours,
    subsidyAmount: subsidyAmount,
    rate: rate,
    message: `当前补贴标准: ${rate}元/小时`
  }
}

/**
 * 获取补贴档位信息
 * @returns {Array} 补贴档位数组
 */
export function getSubsidyTiers() {
  return [
    { min: 0, max: 22, rate: 0, label: '未达到补贴门槛' },
    { min: 22, max: 32, rate: 15, label: '15元/小时' },
    { min: 32, max: 42, rate: 20, label: '20元/小时' },
    { min: 42, max: 60, rate: 23, label: '23元/小时' },
    { min: 60, max: Infinity, rate: 25, label: '25元/小时（封顶2500元）' }
  ]
}


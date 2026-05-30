<template>
  <div class="rule-settings" :class="{ dark: isDarkMode }">
    <button class="rule-settings-toggle" @click="expanded = !expanded">
      <span>值班规则配置</span>
      <span>{{ expanded ? '▾' : '▸' }}</span>
    </button>

    <div v-if="expanded" class="rule-settings-body">
      <p class="rule-settings-hint">可自定义工作日门槛、非工作日休息时段和补贴档位，保存后立即重算。</p>

      <div class="rule-group">
        <h4>工作日规则</h4>
        <div class="rule-grid">
          <label>
            非值班周有效门槛
            <input type="time" v-model="form.thresholdNormal" />
          </label>
          <label>
            值班周有效门槛
            <input type="time" v-model="form.thresholdDutyWeek" />
          </label>
          <label>
            工作日起算点
            <input type="time" v-model="form.overtimeStart" />
          </label>
          <label>
            取整单位（小时）
            <input type="number" step="0.5" min="0.5" v-model.number="form.roundUnit" />
          </label>
        </div>
      </div>

      <div class="rule-group">
        <h4>非工作日休息时段</h4>
        <div class="rule-grid">
          <label>
            午休开始
            <input type="time" v-model="form.nonWorkdayBreaks[0].start" />
          </label>
          <label>
            午休结束
            <input type="time" v-model="form.nonWorkdayBreaks[0].end" />
          </label>
          <label>
            晚饭开始
            <input type="time" v-model="form.nonWorkdayBreaks[1].start" />
          </label>
          <label>
            晚饭结束
            <input type="time" v-model="form.nonWorkdayBreaks[1].end" />
          </label>
        </div>
      </div>

      <div class="rule-group">
        <h4>补贴规则</h4>
        <div class="rule-grid">
          <label>
            补贴门槛（小时）
            <input type="number" min="0" step="0.5" v-model.number="form.subsidyMinHours" />
          </label>
          <label>
            补贴封顶（元）
            <input type="number" min="0" step="100" v-model.number="form.subsidyCap" />
          </label>
        </div>

        <div class="tier-table">
          <div class="tier-row tier-header">
            <span>下限(h)</span>
            <span>上限(h)</span>
            <span>单价(元/h)</span>
          </div>
          <div v-for="(tier, index) in form.tiers" :key="index" class="tier-row">
            <input type="number" min="0" step="0.5" v-model.number="tier.min" />
            <input
              type="number"
              min="0"
              step="0.5"
              :placeholder="index === form.tiers.length - 1 ? '无上限' : ''"
              :value="tier.max === null ? '' : tier.max"
              @input="updateTierMax(index, $event.target.value)"
            />
            <input type="number" min="0" step="1" v-model.number="tier.rate" />
          </div>
        </div>
      </div>

      <div class="rule-actions">
        <button class="btn-secondary" :class="{ dark: isDarkMode }" @click="handleReset">恢复默认</button>
        <button class="btn-primary" :class="{ dark: isDarkMode }" @click="handleSave">保存规则</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue'
import { getDutyRules, resetDutyRules, validateDutyRules } from '../utils/dutyRules.js'

const props = defineProps({
  customConfig: Object,
  isDarkMode: Boolean
})

const emit = defineEmits(['update-custom-config'])

const expanded = ref(false)
const form = ref(getDutyRules(props.customConfig))

const updateTierMax = (index, value) => {
  form.value.tiers[index].max = value === '' ? null : Number(value)
}

watch(
  () => props.customConfig?.dutyRules,
  () => {
    form.value = getDutyRules(props.customConfig)
  },
  { deep: true }
)

const handleSave = () => {
  const payload = JSON.parse(JSON.stringify(form.value))
  payload.tiers = payload.tiers.map((tier) => ({
    min: Number(tier.min),
    max: tier.max === null || tier.max === '' ? null : Number(tier.max),
    rate: Number(tier.rate)
  }))

  const validation = validateDutyRules(payload)
  if (!validation.valid) {
    alert(validation.message)
    return
  }

  emit('update-custom-config', {
    ...props.customConfig,
    dutyRules: payload
  })
  alert('规则已保存')
}

const handleReset = () => {
  if (!confirm('确定恢复默认值班规则吗？')) {
    return
  }
  form.value = resetDutyRules()
  emit('update-custom-config', {
    ...props.customConfig,
    dutyRules: null
  })
}
</script>

<style scoped>
.rule-settings {
  margin-top: 2rem;
  background: white;
  border: 1px solid #e0e0e0;
  border-radius: 8px;
  overflow: hidden;
}

.rule-settings.dark {
  background: #2a2a2a;
  border-color: #444;
}

.rule-settings-toggle {
  width: 100%;
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1rem 1.5rem;
  border: none;
  background: transparent;
  font-size: 1.1rem;
  font-weight: 600;
  cursor: pointer;
  color: inherit;
}

.rule-settings-body {
  padding: 0 1.5rem 1.5rem;
}

.rule-settings-hint {
  margin: 0 0 1rem;
  color: #666;
  font-size: 0.9rem;
}

.rule-settings.dark .rule-settings-hint {
  color: #aaa;
}

.rule-group {
  margin-bottom: 1.5rem;
}

.rule-group h4 {
  margin: 0 0 0.75rem;
}

.rule-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 0.75rem;
}

.rule-grid label {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  font-size: 0.9rem;
}

.rule-grid input,
.tier-row input {
  padding: 0.5rem;
  border: 1px solid #ccc;
  border-radius: 6px;
}

.rule-settings.dark .rule-grid input,
.rule-settings.dark .tier-row input {
  background: #1f1f1f;
  border-color: #555;
  color: #e0e0e0;
}

.tier-table {
  margin-top: 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.tier-row {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.5rem;
  align-items: center;
}

.tier-header {
  font-size: 0.85rem;
  color: #666;
}

.rule-settings.dark .tier-header {
  color: #aaa;
}

.rule-actions {
  display: flex;
  gap: 0.75rem;
  justify-content: flex-end;
}

.btn-primary,
.btn-secondary {
  padding: 0.6rem 1rem;
  border-radius: 6px;
  border: none;
  cursor: pointer;
}

.btn-primary {
  background: #4a90e2;
  color: white;
}

.btn-secondary {
  background: #f0f0f0;
  color: #333;
}

.btn-secondary.dark {
  background: #444;
  color: #e0e0e0;
}
</style>

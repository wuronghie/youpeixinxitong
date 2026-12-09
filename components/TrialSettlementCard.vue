<template>
  <view v-if="visible" class="settle-card">
    <view class="settle-head">
      <text class="settle-title">结算明细</text>
      <text class="settle-badge" :class="isFail ? 'is-fail' : 'is-ok'">{{ resultText }}</text>
    </view>

    <view v-for="row in rows" :key="row.key" class="settle-row">
      <text class="settle-label">{{ row.label }}</text>
      <text class="settle-value" :class="row.tone">{{ row.value }}</text>
    </view>

    <text v-if="isFail && role === 'teacher'" class="settle-note">
      试课不满意：您获得试课原价的 70% 作为课酬，信息费（含优惠券）已全额退回，该家长聊天权限已关闭，可重新发起试课邀请。
    </text>
    <text v-else-if="isFail" class="settle-note">
      试课不满意：教师获得试课原价的 70%，您实付金额中超出该部分已原路退回，使用的优惠券一并返还。教师信息费由平台全额退回教师。
    </text>
    <text v-else class="settle-note">试课成功：您支付的试课费已全额结算给教师，教师信息费由平台收取。</text>
  </view>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  settlement: { type: Object, default: null },
  // 当前登录角色：parent 只看自己的实付与退款，teacher 只看课酬与信息费
  role: { type: String, default: 'parent' }
})

const money = (v) => Number(v || 0).toFixed(2)

const visible = computed(() => {
  const s = props.settlement
  return !!(s && s.is_trial && s.trial_result)
})

const isFail = computed(() => props.settlement && props.settlement.trial_result === 'fail')
const resultText = computed(() => (isFail.value ? '试课不满意' : '试课成功'))

const rows = computed(() => {
  const s = props.settlement
  if (!s) return []
  const list = []

  if (props.role === 'teacher') {
    list.push({ key: 'original', label: '试课原价', value: `¥${money(s.original_amount)}` })
    list.push({
      key: 'income',
      label: isFail.value ? '我的课酬（70%）' : '我的课酬（100%）',
      value: `¥${money(s.teacher_income)}`,
      tone: 'settle-value--income'
    })
    if (isFail.value) {
      list.push({
        key: 'info_fee',
        label: '退回我的信息费',
        value: s.info_fee_refunded
          ? `¥${money(s.info_fee_refund_amount)}`
          : (s.info_fee_amount > 0 ? '待平台退回' : '无信息费记录'),
        tone: s.info_fee_refunded ? 'settle-value--income' : 'settle-value--warn'
      })
      if (s.info_fee_discount_amount > 0) {
        list.push({
          key: 'info_coupon',
          label: '信息费优惠券',
          value: s.info_fee_coupon_returned ? '已返还' : '待返还',
          tone: s.info_fee_coupon_returned ? 'settle-value--income' : 'settle-value--warn'
        })
      }
      list.push({
        key: 'chat',
        label: '与家长聊天权限',
        value: s.chat_closed ? '已关闭' : '保留（信息费待退）'
      })
    } else {
      list.push({ key: 'info_fee', label: '信息费', value: '归平台收取' })
    }
    if (s.teacher_pay_status === 'failed') {
      list.push({
        key: 'pay',
        label: '课酬打款',
        value: s.teacher_pay_fail_reason || '打款失败，待平台处理',
        tone: 'settle-value--warn'
      })
    } else if (s.teacher_pay_status === 'wait_confirm') {
      list.push({ key: 'pay', label: '课酬打款', value: '待您在微信确认收款' })
    }
    return list
  }

  // 家长视角：只展示自己实付、退款与优惠券
  list.push({ key: 'original', label: '试课原价', value: `¥${money(s.original_amount)}` })
  if (s.discount_amount > 0) {
    list.push({ key: 'discount', label: '优惠券抵扣', value: `-¥${money(s.discount_amount)}` })
  }
  list.push({ key: 'paid', label: '实付金额', value: `¥${money(s.parent_paid_amount)}` })
  list.push({ key: 'teacher', label: '教师课酬', value: `¥${money(s.teacher_income)}` })
  if (isFail.value) {
    list.push({
      key: 'refund',
      label: s.parent_refund_done ? '已退回我的金额' : '应退回我的金额',
      value: s.parent_refund_done
        ? `¥${money(s.parent_refund_amount)}`
        : `¥${money(s.parent_refund_amount)}（处理中）`,
      tone: s.parent_refund_done ? 'settle-value--income' : 'settle-value--warn'
    })
    if (s.discount_amount > 0) {
      list.push({
        key: 'coupon',
        label: '优惠券',
        value: s.parent_coupon_returned ? '已返还' : '待返还',
        tone: s.parent_coupon_returned ? 'settle-value--income' : 'settle-value--warn'
      })
    }
  }
  return list
})
</script>

<style scoped>
.settle-card {
  margin: 24rpx 32rpx 0;
  background: #FFFFFF;
  border-radius: 24rpx;
  padding: 28rpx 32rpx;
  box-shadow: 0 8rpx 24rpx rgba(31, 35, 41, 0.04);
}

.settle-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8rpx;
}

.settle-title {
  font-size: 32rpx;
  font-weight: 600;
  color: #1F2329;
}

.settle-badge {
  font-size: 22rpx;
  padding: 4rpx 14rpx;
  border-radius: 999rpx;
}

.settle-badge.is-fail {
  color: #C47A12;
  background: #FFF3E0;
}

.settle-badge.is-ok {
  color: #07A85B;
  background: #E8F8EF;
}

.settle-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 24rpx;
  padding: 18rpx 0;
  border-bottom: 1rpx solid #EBEDF0;
}

.settle-row:last-of-type {
  border-bottom: none;
}

.settle-label {
  flex-shrink: 0;
  font-size: 26rpx;
  color: #8B919C;
}

.settle-value {
  flex: 1;
  text-align: right;
  font-size: 26rpx;
  font-weight: 600;
  color: #1F2329;
  line-height: 1.5;
}

.settle-value--income {
  color: #07C160;
}

.settle-value--warn {
  color: #C47A12;
}

.settle-note {
  display: block;
  margin-top: 16rpx;
  padding: 16rpx 20rpx;
  border-radius: 16rpx;
  background: #F7F8FA;
  font-size: 24rpx;
  color: #5C6370;
  line-height: 1.6;
}
</style>

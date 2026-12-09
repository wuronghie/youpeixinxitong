/**
 * 课程办结后给家长和教师发送服务号通知
 * - notifyAppointmentDoneOa：正式课程完成（预约完成通知）
 * - notifyTrialResultOa：试课成功 / 试课不满意（按角色下发各自金额，不互串）
 */

const { sendAppointmentDone, formatNow } = require('wx-oa-client')

/** 金额文案：整数不带小数，避免 thing 字段被截断后出现错误数字 */
function yuanText(value) {
  const num = Number(value) || 0
  return num.toFixed(2).replace(/\.00$/, '')
}

async function sendDoneToTargets(appointment, { dateText, status, tipOf, clientPrefix }) {
  const appointmentId = appointment._id
  const orderNo = String(appointment.appointment_no || appointmentId || '')
  const targets = [
    {
      user_id: appointment.parent_id,
      role: 'parent',
      pagepath: `pages/appointment/detail?id=${encodeURIComponent(appointmentId)}`
    },
    {
      user_id: appointment.teacher_id,
      role: 'teacher',
      pagepath: `pages-teacher/appointment/detail?id=${encodeURIComponent(appointmentId)}`
    }
  ]
  const results = []
  for (const target of targets) {
    if (!target.user_id) continue
    try {
      const res = await sendAppointmentDone({
        user_id: target.user_id,
        appointment_id: appointmentId,
        order_no: orderNo,
        date: dateText,
        time: dateText,
        status,
        tip: tipOf(target.role),
        pagepath: target.pagepath,
        client_msg_id: `${clientPrefix}_${appointmentId}_${target.role}`
      })
      results.push({ role: target.role, ...res })
    } catch (e) {
      console.warn('[appointment-complete.notifyOa]', target.role, e && (e.message || e))
      results.push({ role: target.role, ok: false, errmsg: e && e.message })
    }
  }
  return results
}

async function notifyAppointmentDoneOa(appointment, time) {
  if (!appointment) return []
  return sendDoneToTargets(appointment, {
    dateText: formatNow(time || Date.now()),
    status: '已完成',
    tipOf: () => '请及时评价课程',
    clientPrefix: 'appt_done'
  })
}

/**
 * 试课结果服务号通知（家长 / 教师各自只看到与自己相关的金额）
 *
 * @param {Object} appointment 预约记录
 * @param {Object} options
 * @param {'success'|'fail'} options.result
 * @param {Number} [options.teacherIncome] 教师课酬（失败时为原价 70%）
 * @param {Number} [options.parentRefundAmount] 退回家长的金额
 * @param {Number} [options.infoFeeRefundAmount] 退回教师的信息费现金
 * @param {Boolean} [options.infoFeeRefunded] 信息费是否已退回
 * @param {Boolean} [options.parentCouponRestored] 家长优惠券是否已返还
 */
async function notifyTrialResultOa(appointment, options = {}) {
  if (!appointment) return []
  const result = options.result === 'fail' ? 'fail' : 'success'
  const status = result === 'fail' ? '试课不满意' : '试课成功'
  const teacherIncome = Number(options.teacherIncome || appointment.teacher_income || 0)
  const parentRefund = Number(
    options.parentRefundAmount != null ? options.parentRefundAmount : appointment.parent_refund_amount
  ) || 0
  const infoFeeRefundAmount = Number(options.infoFeeRefundAmount || 0)
  const infoFeeRefunded = !!options.infoFeeRefunded
  const parentCouponRestored = !!options.parentCouponRestored

  return sendDoneToTargets(appointment, {
    dateText: formatNow(options.time || Date.now()),
    status,
    clientPrefix: `trial_${result}`,
    tipOf: (role) => {
      if (role === 'teacher') {
        if (result === 'fail') {
          const parts = [`课酬${yuanText(teacherIncome)}元`]
          parts.push(infoFeeRefunded
            ? `信息费退${yuanText(infoFeeRefundAmount)}元`
            : '信息费待退')
          if (options.infoFeeCouponRestored) parts.push('券已返还')
          return parts.join('，')
        }
        return `课酬${yuanText(teacherIncome)}元，信息费归平台`
      }
      if (result === 'fail') {
        return parentCouponRestored
          ? `已退${yuanText(parentRefund)}元，优惠券已返还`
          : `已退${yuanText(parentRefund)}元`
      }
      return '试课费已全额结算给教师'
    }
  })
}

module.exports = {
  notifyAppointmentDoneOa,
  notifyTrialResultOa,
  yuanText
}

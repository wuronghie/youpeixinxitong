/**
 * 试课失败资金处理：家长差额退款、优惠券返还、教师信息费退回、关闭聊天权限。
 *
 * 规则（2026/11）：
 *   · 教师收入 = 试课原价 × 70%
 *   · 家长退款 = 实际支付 - 教师收入（用券抵扣部分由平台承担，券同时返还家长）
 *   · 教师信息费 = 现金原路全额退回 + 返还所用优惠券，随后关闭该对聊天权限
 * 例：原价 240、用券 40、实付 200 → 教师 168、家长退 32、双方券各自返还。
 */

function roundCurrency(value) {
  const num = Number(value) || 0
  return Number(num.toFixed(2))
}

const { restoreUserCoupon } = require('coupon-restore')

/** 解析微信支付 out_trade_no */
async function resolveOutTradeNo(db, order) {
  if (!order) return null
  if (order.out_trade_no) return order.out_trade_no
  if (order.order_no) {
    try {
      const uniPayDoc = await db.collection('uni-pay-orders')
        .where({ order_no: order.order_no })
        .limit(1)
        .get()
      if (uniPayDoc.data && uniPayDoc.data.length > 0 && uniPayDoc.data[0].out_trade_no) {
        return uniPayDoc.data[0].out_trade_no
      }
    } catch (e) {
      console.warn('[resolveOutTradeNo] 通过 order_no 查找失败:', e.message)
    }
  }
  if (order.appointment_id) {
    try {
      const uniPayDoc = await db.collection('uni-pay-orders')
        .where({ 'custom.appointment_id': order.appointment_id })
        .limit(1)
        .get()
      if (uniPayDoc.data && uniPayDoc.data.length > 0 && uniPayDoc.data[0].out_trade_no) {
        return uniPayDoc.data[0].out_trade_no
      }
    } catch (e) {
      console.warn('[resolveOutTradeNo] 通过 appointment_id 查找失败:', e.message)
    }
  }
  return null
}

/**
 * 发起微信原路退款，只负责「把钱退回去」，不写业务记录。
 * 家长差额退款与教师信息费退回共用这一层，避免两套退款参数不一致。
 * @returns {{ success: boolean, refundAmount: number, message?: string, skipped?: boolean }}
 */
async function requestWechatRefund(db, paymentOrder, refundAmount, outRefundPrefix, refundDesc) {
  const amount = roundCurrency(refundAmount)
  if (!paymentOrder || amount <= 0) {
    return { success: true, refundAmount: 0, skipped: true }
  }

  const actualPaid = roundCurrency(Number(paymentOrder.amount || 0))
  const safeRefund = Math.min(amount, actualPaid)
  if (safeRefund <= 0) {
    return { success: true, refundAmount: 0, skipped: true }
  }

  const out_trade_no = await resolveOutTradeNo(db, paymentOrder)
  if (!out_trade_no) {
    console.error('[requestWechatRefund] 未找到 out_trade_no', paymentOrder._id)
    return { success: false, refundAmount: safeRefund, message: '未找到支付单号，无法自动退款' }
  }

  const out_refund_no = `${outRefundPrefix}_${String(paymentOrder._id).slice(-8)}_${Date.now()}`
  const uniPayCo = uniCloud.importObject('uni-pay-co', { customUI: true })
  const refundRes = await uniPayCo.refund({
    out_trade_no,
    out_refund_no,
    refund_fee: Math.round(safeRefund * 100),
    refund_desc: refundDesc
  })

  if (!refundRes || refundRes.errCode !== 0) {
    console.error('[requestWechatRefund] uni-pay 退款失败:', refundRes)
    return {
      success: false,
      refundAmount: safeRefund,
      message: (refundRes && refundRes.errMsg) || '退款失败'
    }
  }

  return { success: true, refundAmount: safeRefund, out_refund_no }
}

/**
 * 试课失败时把家长应得的那部分差额原路退回。
 * 金额 = 实际支付 - 教师所得（用券抵扣的部分由平台承担）。
 * @returns {{ success: boolean, refundAmount: number, message?: string }}
 */
async function executeParentPartialRefund(db, paymentOrder, refundAmount, appointment) {
  const amount = roundCurrency(refundAmount)
  if (!paymentOrder || amount <= 0) {
    return { success: true, refundAmount: 0, skipped: true }
  }
  if (paymentOrder.auto_partial_refunded) {
    return { success: true, refundAmount: paymentOrder.auto_partial_refund_amount || amount, skipped: true }
  }

  const refund = await requestWechatRefund(
    db,
    paymentOrder,
    amount,
    'TRIAL30',
    '试课不满意，退还差额试课费'
  )
  if (!refund.success) {
    return { success: false, refundAmount: refund.refundAmount, message: refund.message }
  }
  if (refund.skipped) {
    return { success: true, refundAmount: refund.refundAmount, skipped: true }
  }
  const safeRefund = refund.refundAmount

  const now = Date.now()
  await db.collection('payment-orders').doc(paymentOrder._id).update({
    auto_partial_refunded: true,
    auto_partial_refund_amount: safeRefund,
    auto_partial_refund_time: now,
    refund_amount: safeRefund,
    update_time: now
  })

  try {
    await db.collection('payment-refunds').add({
      order_id: paymentOrder._id,
      order_no: paymentOrder.order_no,
      appointment_id: appointment._id,
      payer_id: appointment.parent_id,
      amount: safeRefund,
      reason: '试课不满意自动退款',
      refund_type: 'only_refund',
      description: '系统自动：试课失败后退回家长应得差额（实付 - 教师所得）',
      status: 'success',
      teacher_review_status: 'approved',
      teacher_id: appointment.teacher_id,
      create_time: now,
      update_time: now,
      finish_time: now
    })
  } catch (e) {
    console.warn('[executeParentPartialRefund] 写入退款记录失败（不影响主流程）:', e)
  }

  return { success: true, refundAmount: safeRefund }
}

/**
 * 查教师为「这个家长」付过的信息费订单。
 * 信息费按「教师+家长」这一对只付一次，可能挂在同对的其它预约上，因此不能只按当前预约查。
 */
async function findPairInfoFeeOrder(db, appointment) {
  const dbCmd = db.command
  const orderRes = await db.collection('payment-orders')
    .where({
      order_type: 'deposit',
      payer_id: appointment.teacher_id,
      status: dbCmd.in(['paid', 'success'])
    })
    .orderBy('payment_time', 'desc')
    .get()

  const orders = (orderRes.data || []).filter(
    (o) => !o.info_fee_refunded && (!o.fee_kind || o.fee_kind === 'info_fee')
  )
  if (!orders.length) return null

  const sameAppointment = orders.find(o => o.appointment_id === appointment._id)
  if (sameAppointment) return sameAppointment

  const appointmentIds = Array.from(new Set(orders.map(o => o.appointment_id).filter(Boolean)))
  if (!appointmentIds.length) return null
  const aptRes = await db.collection('appointments')
    .where({ _id: dbCmd.in(appointmentIds), parent_id: appointment.parent_id })
    .field({ _id: true })
    .get()
  const matchedIds = new Set((aptRes.data || []).map(a => a._id))
  return orders.find(o => matchedIds.has(o.appointment_id)) || null
}

/**
 * 试课失败：信息费全额退回教师（现金原路退回 + 返还使用的优惠券），并记录流水。
 */
async function refundTeacherInfoFee(db, appointment) {
  const infoFeeOrder = await findPairInfoFeeOrder(db, appointment)
  if (!infoFeeOrder) {
    console.log('[refundTeacherInfoFee] 该对没有待退的信息费订单:', appointment._id)
    return { refunded: false, skipped: true, reason: 'no_info_fee_order' }
  }

  const refundAmount = roundCurrency(Number(infoFeeOrder.amount || 0))
  const now = Date.now()

  // 现金原路退回
  const refund = await requestWechatRefund(
    db,
    infoFeeOrder,
    refundAmount,
    'INFOFEE',
    '试课未成功，退回信息费'
  )
  if (!refund.success) {
    console.error('[refundTeacherInfoFee] 信息费退款失败:', refund.message)
    return {
      refunded: false,
      skipped: false,
      refundAmount: refund.refundAmount,
      message: refund.message,
      order_id: infoFeeOrder._id
    }
  }

  // 优惠券一并返还（如有）
  const couponResult = await restoreUserCoupon(
    db,
    infoFeeOrder.user_coupon_id,
    '试课未成功，信息费优惠券返还'
  )

  await db.collection('payment-orders').doc(infoFeeOrder._id).update({
    status: 'refunded',
    info_fee_refunded: true,
    info_fee_refund_amount: refundAmount,
    info_fee_refund_time: now,
    refund_amount: refundAmount,
    refund_reason: '试课未成功，退回信息费',
    update_time: now
  })

  // 教师收支明细留痕（原路退回不动钱包余额，只记流水）
  try {
    await db.collection('teacher-transactions').add({
      teacher_id: appointment.teacher_id,
      type: 'refund',
      title: '信息费退还',
      description: '试课未成功，信息费已原路退回',
      amount: refundAmount,
      status: 'completed',
      appointment_id: appointment._id,
      relate_id: infoFeeOrder._id,
      source: 'info_fee_refund_cash',
      create_time: now,
      update_time: now
    })
  } catch (e) {
    console.warn('[refundTeacherInfoFee] 写入教师流水失败:', e)
  }

  return {
    refunded: true,
    refundAmount,
    order_id: infoFeeOrder._id,
    coupon_restored: couponResult.restored,
    coupon_status: couponResult.status || ''
  }
}

/**
 * 试课失败退回信息费后关闭该对的聊天权限，教师需重新付费才能继续联系。
 */
async function closePairChat(db, appointment) {
  const now = Date.now()
  try {
    const convRes = await db.collection('chat-conversations')
      .where({
        parent_id: appointment.parent_id,
        teacher_id: appointment.teacher_id
      })
      .get()
    const list = convRes.data || []
    for (const conv of list) {
      await db.collection('chat-conversations').doc(conv._id).update({
        chat_enabled: false,
        teacher_deposit_paid: false,
        update_time: now
      })
    }
    console.log('[closePairChat] 已关闭聊天权限:', {
      appointment_id: appointment._id,
      conversations: list.length
    })
    return list.length
  } catch (e) {
    console.error('[closePairChat] 关闭聊天权限失败:', e)
    return 0
  }
}

/**
 * 试课失败结果文案：把「家长退款 / 信息费退回」的异常如实告知，避免用户以为钱已到账。
 */
function buildTrialFailMessage(parentRefundResult, infoFeeResult) {
  const problems = []
  if (parentRefundResult && parentRefundResult.success === false) problems.push('家长退款处理异常')
  if (infoFeeResult && !infoFeeResult.refunded && !infoFeeResult.skipped) problems.push('信息费退回失败')
  if (problems.length) {
    return `试课结果已确认，教师课酬已结算；${problems.join('、')}，请联系平台处理`
  }
  const parts = ['已确认试课不满意，教师获得 70% 课酬']
  if (parentRefundResult && Number(parentRefundResult.refundAmount || 0) > 0) {
    parts.push(`退回家长 ¥${Number(parentRefundResult.refundAmount).toFixed(2)}`)
  }
  if (infoFeeResult && infoFeeResult.refunded) {
    parts.push(`退回教师信息费 ¥${Number(infoFeeResult.refundAmount || 0).toFixed(2)}`)
  }
  parts.push('聊天权限已关闭')
  return parts.join('；')
}

module.exports = {
  executeParentPartialRefund,
  findPairInfoFeeOrder,
  refundTeacherInfoFee,
  closePairChat,
  buildTrialFailMessage
}

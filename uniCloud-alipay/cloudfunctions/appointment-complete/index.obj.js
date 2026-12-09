/**
 * 完成课程云对象
 * 功能：课程完成、试课结算、信息费处理
 *
 * 交易结算规则（2026/11）：
 * 1) 教师信息费（order_type='deposit'，金额=hourly_rate × 2）在聊天开启时支付：
 *    · 试课成功 → 信息费归平台收取
 *    · 试课失败 → 信息费全额退回教师（现金原路退回 + 返还所用优惠券），并关闭该对聊天权限
 * 2) 试课费分账：
 *    · 试课成功 → 教师收入 = 100% × original_amount
 *    · 试课失败 → 教师收入 = 70% × original_amount；
 *      家长退款 = actualPaidAmount - 教师收入（用券抵扣部分由平台承担，券同时返还家长）
 * 3) 对外接口：
 *    · confirmTrialSuccess(appointment_id) — 家长确认试课满意
 *    · confirmTrialFail(appointment_id, reason) — 家长确认试课不满意
 *    · completeCourse(appointment_id) — 正式课程完成
 */

const { resolveAppointmentAttendance } = require('./appointment-attendance-resolver.js')
const { notifyAppointmentPeers } = require('notify-push')
const { notifyAppointmentDoneOa, notifyTrialResultOa } = require('./helpers/notify-oa')
const {
  executeParentPartialRefund,
  refundTeacherInfoFee,
  closePairChat,
  buildTrialFailMessage
} = require('./helpers/trial-settlement.js')
const { restoreUserCoupon } = require('coupon-restore')

// 工具函数（内嵌）
function success(data = null, message = 'success') {
  return {
    code: 0,
    message,
    data,
    timestamp: Date.now()
  }
}

function error(message = 'error', code = -1, data = null) {
  return {
    code,
    message,
    data,
    timestamp: Date.now()
  }
}

/**
 * 计算排课结束时间戳（兼容 schedule / appointment_date 等多字段）
 * @param {Object} appointment 预约信息
 * @returns {Number|null} 结束时间戳（毫秒）
 */
function getAppointmentEndTimestamp(appointment) {
  if (!appointment) return null
  const schedule = appointment.schedule || {}
  const date = schedule.date || appointment.appointment_date || appointment.date
  const startTime = schedule.start_time || appointment.appointment_time || appointment.start_time
  const duration = Number(schedule.duration || appointment.duration || 0)

  if (!date || !startTime) return null

  const startDate = new Date(`${String(date).replace(/-/g, '/')} ${startTime}`)
  if (Number.isNaN(startDate.getTime())) return null

  if (schedule.end_time) {
    const endDate = new Date(`${String(date).replace(/-/g, '/')} ${schedule.end_time}`)
    if (!Number.isNaN(endDate.getTime())) return endDate.getTime()
  }

  if (duration <= 0) return null
  return startDate.getTime() + duration * 3600 * 1000
}

/**
 * 家长确认/结算前置：教师已下课打卡则视为课程已结束，不再校验排课结束时间
 */
function assertReadyForParentConfirm(appointment) {
  if (!appointment.class_ended_at) {
    return { ok: false, message: '教师尚未下课打卡，无法确认结果，请稍后再试' }
  }
  return { ok: true }
}

async function loadResolvedAppointment(db, appointment_id) {
  const appointmentDoc = await db.collection('appointments').doc(appointment_id).get()
  if (!appointmentDoc.data || appointmentDoc.data.length === 0) {
    return null
  }
  const appointment = appointmentDoc.data[0]
  await resolveAppointmentAttendance(db, appointment, { persistHeal: true })
  return appointment
}

function roundCurrency(value) {
  const num = Number(value) || 0
  return Number(num.toFixed(2))
}

async function getLatestPaidCourseOrder(db, appointmentId) {
  const dbCmd = db.command
  const orderDoc = await db.collection('payment-orders')
    .where({
      appointment_id: appointmentId,
      order_type: 'course_fee',
      status: dbCmd.in(['paid', 'success'])
    })
    .orderBy('payment_time', 'desc')
    .limit(1)
    .get()
  return orderDoc.data && orderDoc.data.length > 0 ? orderDoc.data[0] : null
}

function buildSettlementResult(appointment, paymentOrder) {
  const originalAmount = roundCurrency(
    paymentOrder
      ? Number(paymentOrder.original_amount || paymentOrder.total_amount || appointment.total_amount || 0)
      : Number(appointment.total_amount || 0)
  )
  const actualPaidAmount = roundCurrency(
    paymentOrder
      ? Number(paymentOrder.amount || 0)
      : Number(appointment.total_amount || 0)
  )
  const discountAmount = roundCurrency(paymentOrder ? Number(paymentOrder.discount_amount || 0) : 0)
  // 基础结果；试课/正式课的中介费与教师收入由调用方按业务规则覆盖
  const teacherIncome = actualPaidAmount > 0 ? actualPaidAmount : originalAmount
  return {
    originalAmount,
    actualPaidAmount,
    discountAmount,
    hasCoupon: !!(paymentOrder && paymentOrder.user_coupon_id),
    platformFee: 0,
    teacherIncome: roundCurrency(teacherIncome)
  }
}

/**
 * 课程/试课收入：统一打到微信零钱（钱包已暂时停用，失败不再入余额）
 */
async function settleTeacherIncome(teacherId, income = 0, meta = {}) {
  const incomeNum = roundCurrency(income)
  if (incomeNum <= 0) {
    return { settled: false, duplicate: false, auto_transferred: false }
  }

  const db = uniCloud.database()
  const isInfoFeeRefund = meta.source === 'info_fee_refund'
  if (meta.appointment_id) {
    const dupWhere = isInfoFeeRefund
      ? {
          teacher_id: teacherId,
          appointment_id: meta.appointment_id,
          source: 'info_fee_refund'
        }
      : {
          teacher_id: teacherId,
          appointment_id: meta.appointment_id,
          type: 'income'
        }
    const existingTransactionDoc = await db.collection('teacher-transactions')
      .where(dupWhere)
      .limit(1)
      .get()
    if (existingTransactionDoc.data && existingTransactionDoc.data.length > 0) {
      console.log('[结算] 已存在流水，跳过重复结算:', {
        teacher_id: teacherId,
        appointment_id: meta.appointment_id,
        source: meta.source
      })
      return { settled: false, duplicate: true, auto_transferred: false }
    }
  }

  try {
    const teacherWallet = uniCloud.importObject('teacher-wallet', { customUI: true })
    const remark = isInfoFeeRefund
      ? '信息费退还到账'
      : (meta.course_type === 'trial' ? '试课收入到账' : '课程收入到账')
    const res = await teacherWallet.settleToWechat({
      teacher_id: teacherId,
      amount: incomeNum,
      appointment_id: meta.appointment_id || '',
      remark,
      income_title: isInfoFeeRefund ? '信息费退还' : (meta.course_type === 'trial' ? '试课收入' : '课程收入'),
      income_type: isInfoFeeRefund ? 'refund' : 'income',
      income_source: meta.source || 'appointment_complete',
      disable_wallet_fallback: true
    })
    if (res && res.code === 0) {
      const data = res.data || {}
      const ok = !!(data.settled || data.auto_transferred || data.need_confirm || data.skipped)
      return {
        settled: ok,
        duplicate: false,
        auto_transferred: !!data.auto_transferred,
        need_confirm: !!data.need_confirm,
        teacher_paid_wechat: !!(data.auto_transferred || data.need_confirm || data.status === 'pending'),
        fail_reason: data.fail_reason || '',
        transfer: data
      }
    }
    console.warn('[结算] 微信打款失败（不再入钱包）:', res && res.message)
    return {
      settled: false,
      duplicate: false,
      auto_transferred: false,
      fail_reason: (res && res.data && res.data.fail_reason) || (res && res.message) || '微信打款失败',
      fail_reason_public: (res && res.data && res.data.fail_reason_public) || (res && res.message) || '待商家审核',
      merchant_fund_short: !!(res && res.data && res.data.merchant_fund_short)
    }
  } catch (e) {
    console.error('[结算] 微信打款异常（不再入钱包）:', e)
    return {
      settled: false,
      duplicate: false,
      auto_transferred: false,
      fail_reason: e.message || '微信打款异常'
    }
  }
}

/**
 * 确保教师钱包存在，如果不存在则创建
 * @param {String} teacherId 教师ID
 * @returns {Object} 钱包对象
 */
async function ensureTeacherWallet(teacherId) {
  const db = uniCloud.database()
  const walletCollection = db.collection('teacher-wallet')
  
  // 查询钱包
  const walletDoc = await walletCollection.where({ teacher_id: teacherId }).get()
  
  if (walletDoc.data && walletDoc.data.length > 0) {
    return walletDoc.data[0]
  }
  
  // 如果不存在，创建钱包
  const now = Date.now()
  const result = await walletCollection.add({
    teacher_id: teacherId,
    balance: 0,
    frozen_amount: 0,
    total_income: 0,
    total_withdraw: 0,
    deposit_total: 0,
    deposit_refunded: 0,
    create_time: now,
    update_time: now
  })
  
  // 返回新创建的钱包
  const newWalletDoc = await walletCollection.doc(result.id).get()
  return newWalletDoc.data[0]
}

/**
 * 收入流水说明：用家长姓名，不用预约 ID
 */
async function resolveParentIncomeDescription(db, appointmentId, courseType) {
  const courseLabel = courseType === 'trial' ? '试课' : '课程'
  const fallback = `${courseLabel}完成收入结算`
  if (!appointmentId) return fallback
  try {
    const aptDoc = await db.collection('appointments')
      .doc(appointmentId)
      .field({ parent_id: true, course_type: true })
      .get()
    const apt = aptDoc.data && aptDoc.data[0]
    if (!apt || !apt.parent_id) return fallback
    const userDoc = await db.collection('uni-id-users')
      .doc(apt.parent_id)
      .field({ nickname: true, username: true, parent_info: true })
      .get()
    const user = userDoc.data && userDoc.data[0]
    const parentInfo = (user && user.parent_info) || {}
    const parentName = String(
      parentInfo.real_name || (user && (user.nickname || user.username)) || ''
    ).trim()
    if (!parentName || parentName === '家长' || parentName === '用户') return fallback
    const label = (courseType || apt.course_type) === 'trial' ? '试课' : '课程'
    return `家长 ${parentName.slice(0, 20)} · ${label}`
  } catch (e) {
    return fallback
  }
}

/**
 * 更新教师钱包余额，并记录一条交易流水
 * @param {String} teacherId 教师ID
 * @param {Number} income 收入金额
 * @param {Number} depositAmount 信息费退还金额（可选，仅试课失败场景）
 * @param {Object} meta 额外信息：{ appointment_id, course_type, source }
 */
async function updateTeacherWallet(teacherId, income = 0, depositAmount = 0, meta = {}) {
  const wallet = await ensureTeacherWallet(teacherId)
  const db = uniCloud.database()
  const transactionCollection = db.collection('teacher-transactions')
  
  const updateData = {
    update_time: Date.now()
  }
  
  // 确保金额是数字类型，并保留两位小数
  const incomeNum = Number(income) || 0
  const depositNum = Number(depositAmount) || 0
  
  let incomeRounded = 0
  const incomeDescription = await resolveParentIncomeDescription(
    db,
    meta.appointment_id,
    meta.course_type
  )

  if (meta.appointment_id && incomeNum > 0) {
    const existingTransactionDoc = await transactionCollection
      .where({
        teacher_id: teacherId,
        appointment_id: meta.appointment_id,
        type: 'income'
      })
      .limit(1)
      .get()
    if (existingTransactionDoc.data && existingTransactionDoc.data.length > 0) {
      const existingTransaction = existingTransactionDoc.data[0]
      await transactionCollection.doc(existingTransaction._id).update({
        title: meta.course_type === 'trial' ? '试课收入' : '课程收入',
        description: incomeDescription,
        amount: roundCurrency(incomeNum),
        status: 'completed',
        source: meta.source || 'appointment_complete',
        update_time: Date.now()
      })
      console.log('[钱包更新] 已存在交易记录，跳过重复入账:', {
        teacher_id: teacherId,
        appointment_id: meta.appointment_id,
        transaction_id: existingTransaction._id
      })
      return {
        settled: false,
        duplicate: true,
        wallet
      }
    }
  }
  
  if (incomeNum > 0) {
    // 确保金额精度，保留两位小数
    incomeRounded = Number(incomeNum.toFixed(2))
    updateData.balance = Number(((wallet.balance || 0) + incomeRounded).toFixed(2))
    updateData.total_income = Number(((wallet.total_income || 0) + incomeRounded).toFixed(2))
    console.log(`[钱包更新] 收入: ${incomeRounded}元, 余额: ${updateData.balance}元, 总收入: ${updateData.total_income}元`)
  }
  
  let depositRounded = 0
  if (depositNum > 0) {
    depositRounded = Number(depositNum.toFixed(2))
    updateData.balance = Number(((updateData.balance || wallet.balance || 0) + depositRounded).toFixed(2))
    updateData.deposit_refunded = Number(((wallet.deposit_refunded || 0) + depositRounded).toFixed(2))
    console.log(`[钱包更新] 信息费退还: ${depositRounded}元`)
  }
  
  await db.collection('teacher-wallet').doc(wallet._id).update(updateData)
  
  console.log(`[钱包更新完成] teacherId=${teacherId}, income=${incomeNum}元, deposit=${depositNum}元, 最终余额=${updateData.balance || wallet.balance}元`)
  
  // 如果有有效收入，顺带写一条交易记录，供教师钱包“收支明细”展示
  try {
    if (incomeRounded > 0) {
      const now = Date.now()
      const transaction = {
        teacher_id: teacherId,
        type: 'income',
        title: meta.course_type === 'trial' ? '试课收入' : '课程收入',
        description: incomeDescription,
        amount: incomeRounded,
        status: 'completed',
        appointment_id: meta.appointment_id || null,
        source: meta.source || 'appointment_complete',
        create_time: now,
        update_time: now
      }
      await transactionCollection.add(transaction)
      console.log('[钱包更新] 已写入教师交易记录:', {
        teacher_id: teacherId,
        amount: incomeRounded,
        appointment_id: meta.appointment_id
      })
    }
  } catch (e) {
    console.error('[钱包更新] 写入教师交易记录失败:', e)
    // 不影响主流程
  }

  // 信息费退还也写一条教师钱包流水，便于收支明细展示
  try {
    if (depositRounded > 0) {
      const now = Date.now()
      const transaction = {
        teacher_id: teacherId,
        type: 'refund',
        title: '信息费退还',
        description: incomeDescription.includes('家长')
          ? `${incomeDescription}，信息费已退回`
          : (meta.appointment_id ? '试课未成功，信息费已退回' : '信息费退还'),
        amount: depositRounded,
        status: 'completed',
        appointment_id: meta.appointment_id || null,
        source: meta.source || 'info_fee_refund',
        create_time: now,
        update_time: now
      }
      await transactionCollection.add(transaction)
      console.log('[钱包更新] 已写入信息费退还流水:', {
        teacher_id: teacherId,
        amount: depositRounded,
        appointment_id: meta.appointment_id
      })
    }
  } catch (e) {
    console.error('[钱包更新] 写入信息费退还流水失败:', e)
  }

  return {
    settled: incomeRounded > 0 || depositRounded > 0,
    duplicate: false,
    wallet
  }
}

/**
 * 累计学生 = 预约过试课的去重家长数（邀请发出即算）
 */
async function countAcceptedTrialStudents(db, teacher_id) {
  const dbCmd = db.command
  const agg = await db.collection('appointments')
    .aggregate()
    .match({
      teacher_id,
      course_type: 'trial',
      status: dbCmd.in([
        'trial_invited',
        'pending_payment',
        'pending_confirm',
        'confirmed',
        'in_progress',
        'completed',
        'cancelled',
        'refunded'
      ])
    })
    .group({
      _id: '$parent_id'
    })
    .count('total')
    .end()

  return agg.data && agg.data.length > 0 ? Number(agg.data[0].total || 0) : 0
}

module.exports = {
  _before: function() {
    // 云对象前置方法
  },
  
  /**
   * 家长确认试课成功
   * @param {Object} params
   * @param {String} params.appointment_id 预约ID
   * @returns {Object}
   */
  async confirmTrialSuccess(params) {
    const { appointment_id } = params
    
    try {
      const db = uniCloud.database()
      
      const appointment = await loadResolvedAppointment(db, appointment_id)
      if (!appointment) {
        return error('预约不存在')
      }
      
      // 3. 验证状态（权限验证已在调用方完成）
      
      if (appointment.course_type !== 'trial') {
        return error('只有试课可以确认成功')
      }
      
      if (!['pending_confirm', 'confirmed', 'in_progress'].includes(appointment.status)) {
        return error('当前预约状态不允许确认')
      }

      const readyCheck = assertReadyForParentConfirm(appointment)
      if (!readyCheck.ok) {
        return error(readyCheck.message)
      }

      // 4. 查询支付订单，获取原价和优惠金额（如果使用了优惠券）
      const paymentOrder = await getLatestPaidCourseOrder(db, appointment_id)
      const settlement = buildSettlementResult(appointment, paymentOrder)
      // 试课成功：教师获得 100% 试课费（以原价 original_amount 为基数）
      settlement.teacherIncome = roundCurrency(settlement.originalAmount)
      settlement.platformFee = roundCurrency(Math.max(0, settlement.actualPaidAmount - settlement.teacherIncome))
      
      console.log('[confirmTrialSuccess] 支付订单信息:', {
        appointment_id,
        originalAmount: settlement.originalAmount,
        discountAmount: settlement.discountAmount,
        hasCoupon: settlement.hasCoupon,
        paymentOrder: paymentOrder ? {
          order_no: paymentOrder.order_no,
          original_amount: paymentOrder.original_amount,
          discount_amount: paymentOrder.discount_amount,
          user_coupon_id: paymentOrder.user_coupon_id
        } : null
      })
      
      console.log('[confirmTrialSuccess] 试课成功结算（100% 给教师）:', {
        appointment_id,
        course_type: appointment.course_type,
        originalAmount: settlement.originalAmount,
        actualPaidAmount: settlement.actualPaidAmount,
        teacherIncome: settlement.teacherIncome,
        platformFee: settlement.platformFee
      })
      
      // 6. 更新预约状态与结算字段
      const settlementTime = Date.now()
      await db.collection('appointments').doc(appointment_id).update({
        status: 'completed',
        complete_time: settlementTime,
        trial_result: 'success',
        platform_fee: settlement.platformFee,
        teacher_income: settlement.teacherIncome,
        wallet_settled: false,
        wallet_settlement_amount: settlement.teacherIncome,
        update_time: settlementTime
      })
      
      // 7. 教师收入：优先自动到微信零钱
      const walletResult = await settleTeacherIncome(appointment.teacher_id, settlement.teacherIncome, {
        appointment_id,
        course_type: appointment.course_type,
        source: 'trial_complete'
      })
      const paidWechat = !!(walletResult.teacher_paid_wechat || walletResult.auto_transferred || walletResult.need_confirm)
      await db.collection('appointments').doc(appointment_id).update({
        wallet_settled: false,
        teacher_paid_wechat: paidWechat || !!walletResult.duplicate,
        teacher_pay_status: walletResult.need_confirm
          ? 'wait_confirm'
          : (walletResult.auto_transferred ? 'ok' : (walletResult.fail_reason ? 'failed' : '')),
        teacher_pay_fail_reason: walletResult.fail_reason || '',
        wallet_settlement_time: Date.now(),
        wallet_settlement_amount: settlement.teacherIncome,
        update_time: Date.now()
      })
      
      // 8. 更新教师试课统计数据
      // 计算试课统计数据
      const dbCmd = db.command
      const trialAppointments = await db.collection('appointments')
        .where({
          teacher_id: appointment.teacher_id,
          course_type: 'trial',
          status: dbCmd.in(['completed', 'refunded', 'cancelled'])
        })
        .get()
      
      const trialCount = trialAppointments.data ? trialAppointments.data.length : 0
      const trialSuccessCount = trialAppointments.data
        ? trialAppointments.data.filter(a => {
            const isCompleted = a.status === 'completed'
            // 兼容历史数据：早期已完成试课可能没有写入 trial_result，也视为成功
            const isSuccess = !a.trial_result || a.trial_result === 'success'
            return isCompleted && isSuccess
          }).length
        : 0
      const trialSuccessRate = trialCount > 0 ? (trialSuccessCount / trialCount) : 0
      const totalStudents = await countAcceptedTrialStudents(db, appointment.teacher_id)
      
      await db.collection('teacher-profiles')
        .where({ teacher_id: appointment.teacher_id })
        .update({
          total_courses: db.command.inc(1),
          total_students: totalStudents,
          trial_count: trialCount,
          trial_success_count: trialSuccessCount,
          trial_success_rate: Number(trialSuccessRate.toFixed(2)),
          update_time: Date.now()
        })
      
      console.log('试课成功确认，教师收益已结算', {
        trialCount,
        trialSuccessCount,
        totalStudents,
        paidWechat
      })

      try {
        await notifyAppointmentPeers(appointment, {
          status: 'completed',
          title: '试课已完成',
          content: '家长已确认试课成功，收益已结算',
          extra: { action: 'trial_success' },
          excludeUserId: appointment.parent_id
        })
      } catch (pushErr) {
        console.warn('[confirmTrialSuccess] push 失败:', pushErr)
      }
      try {
        await notifyTrialResultOa(appointment, {
          result: 'success',
          time: settlementTime,
          teacherIncome: settlement.teacherIncome
        })
      } catch (oaErr) {
        console.warn('[confirmTrialSuccess] 服务号通知失败:', oaErr && (oaErr.message || oaErr))
      }
      
      return success({
        appointment_id,
        status: 'completed',
        platform_fee: settlement.platformFee,
        teacher_income: settlement.teacherIncome,
        can_review: true
      }, '试课已完成，可以评价教师了')
      
    } catch (e) {
      console.error('确认试课成功失败:', e)
      return error(e.message || '操作失败')
    }
  },
  
  /**
   * 家长确认试课不满意
   *
   * 结算规则：
   *   · 教师收入 = 70% × original_amount
   *   · 家长退款 = actualPaidAmount - 教师收入（微信原路退回），用券抵扣部分由平台承担
   *   · 家长用券 → 返还优惠券
   *   · 教师信息费 → 现金原路全额退回 + 返还所用优惠券，随后关闭该对聊天权限
   *
   * @param {Object} params
   * @param {String} params.appointment_id 预约ID
   * @param {String} [params.reason] 不满意原因（写入 trial_fail_reason）
   * @returns {Object}
   */
  async confirmTrialFail(params) {
    const { appointment_id, reason = '' } = params || {}

    try {
      const db = uniCloud.database()

      // 1. 解析家长身份（与 confirmTrialSuccess 保持一致：调用方需自行鉴权或通过 token）
      const token = (this.getUniIdToken && this.getUniIdToken()) || ''
      let parent_id = null
      if (token) {
        try {
          const decoded = Buffer.from(token, 'base64').toString('utf-8')
          const parts = decoded.split('_')
          parent_id = parts.length >= 1 ? parts[0] : null
        } catch (e) {
          // ignore
        }
      }

      // 2. 查询预约（含旧数据打卡自愈）
      const appointment = await loadResolvedAppointment(db, appointment_id)
      if (!appointment) {
        return error('预约不存在')
      }

      // 3. 校验权限 + 状态
      if (parent_id && appointment.parent_id !== parent_id) {
        return error('只能操作自己的预约')
      }
      if (appointment.course_type !== 'trial') {
        return error('只有试课可以确认结果')
      }
      if (!['pending_confirm', 'confirmed', 'in_progress'].includes(appointment.status)) {
        return error('当前预约状态不允许确认结果')
      }

      const readyCheck = assertReadyForParentConfirm(appointment)
      if (!readyCheck.ok) {
        return error(readyCheck.message)
      }

      // 5. 试课失败结算：
      //    教师拿原价的 70%；家长拿回「实付 - 教师所得」的差额，用券抵扣的部分由平台承担。
      //    例：原价 240、用券 40、实付 200 → 教师 168、家长退 32、平台 0。
      const paymentOrder = await getLatestPaidCourseOrder(db, appointment_id)
      const settlement = buildSettlementResult(appointment, paymentOrder)
      const teacherShareRate = 0.7
      settlement.teacherIncome = roundCurrency(settlement.originalAmount * teacherShareRate)
      const parentRefundAmount = roundCurrency(
        Math.max(0, settlement.actualPaidAmount - settlement.teacherIncome)
      )
      settlement.platformFee = roundCurrency(
        Math.max(0, settlement.actualPaidAmount - settlement.teacherIncome - parentRefundAmount)
      )

      console.log('[confirmTrialFail] 试课失败结算（教师 70% + 家长差额退款）:', {
        appointment_id,
        originalAmount: settlement.originalAmount,
        actualPaidAmount: settlement.actualPaidAmount,
        discountAmount: settlement.discountAmount,
        teacherShareRate,
        teacherIncome: settlement.teacherIncome,
        parentRefundAmount,
        platformFee: settlement.platformFee
      })

      // 6. 更新预约状态：completed + trial_result=fail（不再是 refunded）
      const settlementTime = Date.now()
      await db.collection('appointments').doc(appointment_id).update({
        status: 'completed',
        complete_time: settlementTime,
        trial_result: 'fail',
        trial_fail_reason: reason || '',
        platform_fee: settlement.platformFee,
        teacher_income: settlement.teacherIncome,
        parent_refund_amount: parentRefundAmount,
        wallet_settled: false,
        wallet_settlement_amount: settlement.teacherIncome,
        update_time: settlementTime
      })

      // 7. 教师收入：优先自动到微信零钱（试课失败 70%）
      const walletResult = await settleTeacherIncome(
        appointment.teacher_id,
        settlement.teacherIncome,
        {
          appointment_id,
          course_type: appointment.course_type,
          source: 'trial_fail_complete'
        }
      )
      const paidWechat = !!(walletResult.teacher_paid_wechat || walletResult.auto_transferred || walletResult.need_confirm)
      await db.collection('appointments').doc(appointment_id).update({
        wallet_settled: false,
        teacher_paid_wechat: paidWechat || !!walletResult.duplicate,
        teacher_pay_status: walletResult.need_confirm
          ? 'wait_confirm'
          : (walletResult.auto_transferred ? 'ok' : (walletResult.fail_reason ? 'failed' : '')),
        teacher_pay_fail_reason: walletResult.fail_reason || '',
        wallet_settlement_time: Date.now(),
        wallet_settlement_amount: settlement.teacherIncome,
        update_time: Date.now()
      })

      // 7.1 家长退回差额；用券抵扣的部分同时返还优惠券
      let parentRefundResult = { success: true, refundAmount: 0, skipped: true }
      let parentCouponResult = { restored: false, skipped: true }
      if (paymentOrder && parentRefundAmount > 0) {
        parentRefundResult = await executeParentPartialRefund(
          db,
          paymentOrder,
          parentRefundAmount,
          appointment
        )
        if (!parentRefundResult.success) {
          console.error('[confirmTrialFail] 家长差额退款失败:', parentRefundResult.message)
        } else {
          await db.collection('appointments').doc(appointment_id).update({
            parent_refund_amount: parentRefundResult.refundAmount,
            refund_status: parentRefundResult.refundAmount > 0 ? 'partial_auto' : appointment.refund_status,
            update_time: Date.now()
          })
        }
      }
      if (paymentOrder && paymentOrder.user_coupon_id) {
        parentCouponResult = await restoreUserCoupon(
          db,
          paymentOrder.user_coupon_id,
          '试课未成功，试课费优惠券返还'
        )
      }

      // 8. 信息费全额退回教师（现金原路退回 + 返还优惠券），退回后再关闭该对聊天权限。
      //    退款失败时保留聊天权限（钱还没退回，不能先断掉教师已付费的权益），由平台补退。
      const infoFeeResult = await refundTeacherInfoFee(db, appointment)
      const canCloseChat = infoFeeResult.refunded || infoFeeResult.skipped
      const closedChatCount = canCloseChat ? await closePairChat(db, appointment) : 0

      // 9. 更新教师试课统计 + 学员数
      const dbCmd = db.command
      const trialAppointments = await db.collection('appointments')
        .where({
          teacher_id: appointment.teacher_id,
          course_type: 'trial',
          status: dbCmd.in(['completed', 'refunded', 'cancelled'])
        })
        .get()
      const trialCount = trialAppointments.data ? trialAppointments.data.length : 0
      const trialSuccessCount = trialAppointments.data
        ? trialAppointments.data.filter(a => {
            const isCompleted = a.status === 'completed'
            const isSuccess = !a.trial_result || a.trial_result === 'success'
            return isCompleted && isSuccess
          }).length
        : 0
      const trialSuccessRate = trialCount > 0 ? (trialSuccessCount / trialCount) : 0
      const totalStudents = await countAcceptedTrialStudents(db, appointment.teacher_id)
      await db.collection('teacher-profiles')
        .where({ teacher_id: appointment.teacher_id })
        .update({
          total_students: totalStudents,
          trial_count: trialCount,
          trial_success_count: trialSuccessCount,
          trial_success_rate: Number(trialSuccessRate.toFixed(2)),
          update_time: Date.now()
        })

      try {
        await notifyAppointmentPeers(appointment, {
          status: 'completed',
          title: '试课结果已确认',
          content: infoFeeResult.refunded
            ? `家长已确认试课不满意，课酬 ¥${roundCurrency(settlement.teacherIncome).toFixed(2)} 已结算，信息费 ¥${roundCurrency(infoFeeResult.refundAmount).toFixed(2)} 已退回，聊天权限已关闭`
            : `家长已确认试课不满意，课酬 ¥${roundCurrency(settlement.teacherIncome).toFixed(2)} 已结算（信息费待平台退回）`,
          extra: {
            action: 'trial_fail',
            info_fee_refunded: !!infoFeeResult.refunded
          },
          excludeUserId: appointment.parent_id
        })
      } catch (pushErr) {
        console.warn('[confirmTrialFail] push 失败:', pushErr)
      }

      try {
        await notifyTrialResultOa(appointment, {
          result: 'fail',
          time: settlementTime,
          teacherIncome: settlement.teacherIncome,
          parentRefundAmount: parentRefundResult.refundAmount || parentRefundAmount,
          infoFeeRefundAmount: infoFeeResult.refundAmount || 0,
          infoFeeRefunded: !!infoFeeResult.refunded,
          infoFeeCouponRestored: !!infoFeeResult.coupon_restored,
          parentCouponRestored: !!parentCouponResult.restored
        })
      } catch (oaErr) {
        console.warn('[confirmTrialFail] 服务号通知失败:', oaErr && (oaErr.message || oaErr))
      }

      return success({
        appointment_id,
        status: 'completed',
        trial_result: 'fail',
        teacher_income: settlement.teacherIncome,
        parent_refund_amount: parentRefundResult.refundAmount || parentRefundAmount,
        platform_fee: settlement.platformFee,
        parent_coupon_restored: !!parentCouponResult.restored,
        info_fee_refunded: !!infoFeeResult.refunded,
        info_fee_refund_amount: infoFeeResult.refundAmount || 0,
        info_fee_coupon_restored: !!infoFeeResult.coupon_restored,
        info_fee_refund_failed_reason: infoFeeResult.refunded ? '' : (infoFeeResult.message || ''),
        chat_closed: closedChatCount > 0,
        can_review: true,
        can_reinvite_trial: true
      }, buildTrialFailMessage(parentRefundResult, infoFeeResult))
    } catch (e) {
      console.error('[confirmTrialFail] 试课失败确认异常:', e)
      return error(e.message || '操作失败')
    }
  },

  /**
   * @deprecated 旧版自动退款流程，已废弃。
   *
   * 新版规则：试课不满意请调 confirmTrialFail（仅结算，不退家长）；
   * 异常退款（如教师爽约/欺诈）请调用 payment-refund.apply 提交退款申请，由管理员审核。
   * 该方法保留以避免老版本客户端调用失败，调用时直接返回引导信息。
   *
   * @param {Object} params
   * @param {String} params.appointment_id 预约ID
   * @param {String} [params.reason] 不满意原因
   * @returns {Object}
   */
  async requestRefund(params) {
    console.warn('[requestRefund][deprecated] 旧自动退款入口被调用，已禁用:', params)
    return error(
      '该入口已升级：试课不满意请使用「确认试课不满意」（confirmTrialFail）。如需异常退款（教师爽约等），请通过订单详情页提交退款申请，由管理员审核。',
      4090
    )
  },

  /**
   * 正式课程完成
   * @param {Object} params
   * @param {String} params.appointment_id 预约ID
   * @returns {Object}
   */
  async completeCourse(params) {
    const { appointment_id } = params
    
    try {
      const db = uniCloud.database()
      
      console.log('[completeCourse] 接收到完成正式课程请求:', {
        appointment_id
      })
      
      // 2. 查询预约（含旧数据打卡自愈）
      const appointment = await loadResolvedAppointment(db, appointment_id)
      
      if (!appointment) {
        console.error('[completeCourse] 预约不存在:', { appointment_id })
        return error('预约不存在')
      }
      
      console.log('[completeCourse] 读取到预约信息:', {
        appointment_id,
        teacher_id: appointment.teacher_id,
        parent_id: appointment.parent_id,
        course_type: appointment.course_type,
        status: appointment.status,
        total_amount: appointment.total_amount,
        original_amount_in_appointment: appointment.original_amount
      })
      
      // 3. 验证状态
      if (appointment.course_type !== 'regular') {
        console.warn('[completeCourse] 非正式课程调用 completeCourse，被拒绝:', {
          appointment_id,
          course_type: appointment.course_type
        })
        return error('只有正式课程可以执行此操作')
      }
      
      // 允许 pending_confirm / confirmed / in_progress 三种状态，由前置流程控制何时可点“确认完成”
      if (!['pending_confirm', 'confirmed', 'in_progress'].includes(appointment.status)) {
        console.warn('[completeCourse] 当前状态不允许完成:', {
          appointment_id,
          status: appointment.status
        })
        return error('当前预约状态不允许完成')
      }

      // 3.1 正式课同样要求教师已完成下课打卡
      if (!appointment.class_ended_at) {
        console.warn('[completeCourse] 教师尚未下课打卡:', { appointment_id })
        return error('教师尚未下课打卡，无法确认完成')
      }

      // 4. 查询支付订单，获取原价和优惠金额
      const paymentOrder = await getLatestPaidCourseOrder(db, appointment_id)
      const settlement = buildSettlementResult(appointment, paymentOrder)
      // 正式课规则：试课成功一次后平台不收费；优惠券由平台承担，教师获得完整课程金额
      settlement.platformFee = 0
      settlement.teacherIncome = roundCurrency(settlement.originalAmount)
      
      console.log('[completeCourse] 支付订单信息:', {
        appointment_id,
        originalAmount: settlement.originalAmount,
        discountAmount: settlement.discountAmount,
        hasCoupon: settlement.hasCoupon,
        paymentOrder: paymentOrder ? {
          order_no: paymentOrder.order_no,
          original_amount: paymentOrder.original_amount,
          discount_amount: paymentOrder.discount_amount,
          user_coupon_id: paymentOrder.user_coupon_id
        } : null
      })
      
      // 7. 更新预约状态和结算字段
      const settlementTime = Date.now()
      await db.collection('appointments').doc(appointment_id).update({
        status: 'completed',
        complete_time: settlementTime,
        platform_fee: settlement.platformFee,
        teacher_income: settlement.teacherIncome,
        wallet_settled: false,
        wallet_settlement_amount: settlement.teacherIncome,
        update_time: settlementTime
      })
      
      // 8. 教师收入：优先自动到微信零钱
      if (settlement.teacherIncome > 0) {
        console.log('[completeCourse] 即将结算教师收入:', {
          teacher_id: appointment.teacher_id,
          teacherIncome: settlement.teacherIncome,
          appointment_id
        })
        const walletResult = await settleTeacherIncome(appointment.teacher_id, settlement.teacherIncome, {
          appointment_id,
          course_type: appointment.course_type,
          source: 'regular_complete'
        })
        const paidWechat = !!(walletResult.teacher_paid_wechat || walletResult.auto_transferred || walletResult.need_confirm)
        await db.collection('appointments').doc(appointment_id).update({
          wallet_settled: false,
          teacher_paid_wechat: paidWechat || !!walletResult.duplicate,
          teacher_pay_status: walletResult.need_confirm
            ? 'wait_confirm'
            : (walletResult.auto_transferred ? 'ok' : (walletResult.fail_reason ? 'failed' : '')),
          teacher_pay_fail_reason: walletResult.fail_reason || '',
          wallet_settlement_time: Date.now(),
          wallet_settlement_amount: settlement.teacherIncome,
          update_time: Date.now()
        })
        console.log('[completeCourse] 教师收入结算完成:', {
          teacher_id: appointment.teacher_id,
          teacherIncome: settlement.teacherIncome,
          auto_transferred: walletResult.auto_transferred,
          paidWechat,
          appointment_id
        })
      } else {
        console.warn(`[completeCourse] 教师收入为0或无效，跳过结算: teacherIncome=${settlement.teacherIncome}, appointment_id=${appointment_id}`)
      }
      
      // 9. 更新教师统计
      await db.collection('teacher-profiles')
        .where({ teacher_id: appointment.teacher_id })
        .update({
          total_courses: db.command.inc(1),
          update_time: Date.now()
        })
      
      console.log('[completeCourse] 正式课程已完成，结算信息:', {
        appointment_id,
        originalAmount: settlement.originalAmount,
        discountAmount: settlement.discountAmount,
        hasCoupon: settlement.hasCoupon,
        platformFee: settlement.platformFee,
        teacherIncome: settlement.teacherIncome
      })

      try {
        await notifyAppointmentPeers(appointment, {
          status: 'completed',
          title: '课程已完成',
          content: '家长已确认课程完成，收益已结算',
          extra: { action: 'course_complete' },
          excludeUserId: appointment.parent_id
        })
      } catch (pushErr) {
        console.warn('[completeCourse] push 失败:', pushErr)
      }
      try {
        await notifyAppointmentDoneOa(appointment, settlementTime)
      } catch (oaErr) {
        console.warn('[completeCourse] 服务号通知失败:', oaErr && (oaErr.message || oaErr))
      }
      
      return success({
        appointment_id,
        status: 'completed',
        platform_fee: settlement.platformFee,
        teacher_income: settlement.teacherIncome,
        can_review: true
      }, '课程已完成，可以评价教师了')
      
    } catch (e) {
      console.error('完成课程失败:', e)
      return error(e.message || '操作失败')
    }
  },
  
  /**
   * 获取用户信息（内部方法）
   */
  getClientInfo() {
    return this.getUniCloudClientInfo ? this.getUniCloudClientInfo() : {}
  }
}


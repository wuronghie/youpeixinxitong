/**
 * 商家转账分单工具（纯函数，不访问数据库）
 *
 * 背景：微信「商家转账」有单笔限额（商户平台 → 产品中心 → 商家转账 → 产品设置），
 * 超限的课酬必须拆成多笔转出。一张打款单（teacher-withdraw-requests）对应多个子转账单，
 * 每个子单独立有 out_bill_no / 状态 / 确认 package。
 */

const MIN_BILL_AMOUNT = 0.3 // 微信商家转账最小金额（元）
const DEFAULT_MAX_BILL_AMOUNT = 200 // 商户平台默认单笔限额（元）
const MAX_BILLS = 50 // 一张单最多拆多少笔（200 × 50 = 1 万元），超过必须报错而不是少转
const OUT_BILL_NO_MAX_LEN = 32

function roundCurrency(value) {
  const num = Number(value) || 0
  return Number(num.toFixed(2))
}

/**
 * 读取单笔限额配置；非法值回退到默认值
 */
function normalizeMaxAmount(raw, fallback = DEFAULT_MAX_BILL_AMOUNT) {
  const num = roundCurrency(raw)
  const fb = roundCurrency(fallback)
  if (num >= MIN_BILL_AMOUNT) return num
  return fb >= MIN_BILL_AMOUNT ? fb : DEFAULT_MAX_BILL_AMOUNT
}

/**
 * 把总额拆成若干笔 ≤ 单笔限额的金额
 * 尽量均分（600 拆 3 笔各 200，650 拆 4 笔各 162.5），避免出现零头尾单
 * @returns {Number[]}
 */
function splitAmounts(totalAmount, maxAmount) {
  const total = roundCurrency(totalAmount)
  const cap = normalizeMaxAmount(maxAmount)
  if (total <= 0) return []
  if (total <= cap) return [total]

  let count = Math.ceil(total / cap)
  if (count > MAX_BILLS) count = MAX_BILLS
  const base = roundCurrency(total / count)
  if (base > cap) {
    // 笔数被 MAX_BILLS 截断时退回顺序切分，保证每笔都不超限
    return sequentialSplit(total, cap)
  }

  const amounts = []
  let left = total
  for (let i = 0; i < count - 1; i++) {
    amounts.push(base)
    left = roundCurrency(left - base)
  }
  amounts.push(roundCurrency(left))

  const valid = amounts.filter((item) => item >= MIN_BILL_AMOUNT)
  // 均分出现小于最小金额的尾单时，改用顺序切分
  if (valid.length !== amounts.length) return sequentialSplit(total, cap)
  return valid
}

function sequentialSplit(total, cap) {
  const amounts = []
  let left = roundCurrency(total)
  while (left > 0 && amounts.length < MAX_BILLS) {
    const piece = left > cap ? cap : left
    amounts.push(roundCurrency(piece))
    left = roundCurrency(left - piece)
  }
  return amounts.filter((item) => item >= MIN_BILL_AMOUNT)
}

/**
 * 生成子单商户单号：微信要求 6-32 位，只允许字母数字与 _-|*
 */
function buildOutBillNo(base, index) {
  const suffix = `_${index + 1}`
  const raw = String(base || '').replace(/[^0-9a-zA-Z_\-|*]/g, '')
  const keep = Math.max(OUT_BILL_NO_MAX_LEN - suffix.length, 1)
  return `${raw.slice(0, keep)}${suffix}`
}

function randomSuffix() {
  return Math.random().toString(36).slice(2, 8)
}

/**
 * 按单笔限额需要拆成几笔（用于校验是否能在一张单内转完）
 */
function requiredBillCount(totalAmount, maxAmount) {
  const total = roundCurrency(totalAmount)
  const cap = normalizeMaxAmount(maxAmount)
  if (total <= 0) return 0
  if (total <= cap) return 1
  return Math.ceil(total / cap)
}

/**
 * 规划子单：每笔 ≤ 单笔限额
 * @param {Number} totalAmount 本次要转出的总额（元）
 * @param {Number} maxAmount 单笔限额（元）
 * @param {Object} options { basePrefix }
 */
function planBills(totalAmount, maxAmount, options = {}) {
  const prefix = options.basePrefix || `TW${Date.now()}${randomSuffix()}`
  const amounts = splitAmounts(totalAmount, maxAmount)
  const now = Date.now()
  return amounts.map((amount, index) => ({
    out_bill_no: buildOutBillNo(prefix, index),
    amount,
    state: 'INIT',
    paid: false,
    payment_no: '',
    package_info: '',
    fail_reason: '',
    create_time: now
  }))
}

/**
 * 微信转账接口返回 → 子单状态
 * 未知状态一律按「处理中」，避免误判失败导致重复打款
 */
function mapTransferResult(result) {
  if (!result || !result.success) {
    return {
      state: 'FAILED',
      paid: false,
      need_confirm: false,
      package_info: '',
      payment_no: '',
      fail_reason: (result && result.message) || '转账失败'
    }
  }

  const wxState = String(result.state || '').toUpperCase()
  const paymentNo = result.payment_no || ''
  const packageInfo = result.package_info || ''

  if (wxState === 'SUCCESS') {
    return { state: 'SUCCESS', paid: true, need_confirm: false, package_info: '', payment_no: paymentNo, fail_reason: '' }
  }
  if (wxState === 'WAIT_USER_CONFIRM' || packageInfo) {
    return {
      state: 'WAIT_USER_CONFIRM',
      paid: false,
      need_confirm: true,
      package_info: packageInfo,
      payment_no: paymentNo,
      fail_reason: ''
    }
  }
  if (['ACCEPTED', 'PROCESSING', 'TRANSFERING', 'TRANSFER_SUCCESS'].includes(wxState)) {
    return { state: 'PROCESSING', paid: false, need_confirm: false, package_info: '', payment_no: paymentNo, fail_reason: '' }
  }
  if (['FAIL', 'FAILED', 'CANCELLED', 'CANCELED'].includes(wxState)) {
    return {
      state: 'FAILED',
      paid: false,
      need_confirm: false,
      package_info: '',
      payment_no: paymentNo,
      fail_reason: result.message || wxState
    }
  }
  return { state: 'PROCESSING', paid: false, need_confirm: false, package_info: '', payment_no: paymentNo, fail_reason: '' }
}

/**
 * 汇总子单状态 → 打款单状态
 * - 全部成功：completed
 * - 有已到账但仍有待确认：wait_confirm（paid_amount 记已到账部分）
 * - 有处理中 / 未发起：pending
 * - 全部失败：failed
 */
function aggregateBills(bills) {
  const list = Array.isArray(bills) ? bills : []
  const paidBills = list.filter((b) => b && (b.paid || b.state === 'SUCCESS'))
  const initBills = list.filter((b) => b && (!b.state || b.state === 'INIT'))
  const confirmBills = list.filter((b) => b && b.state === 'WAIT_USER_CONFIRM')
  const processingBills = list.filter((b) => b && b.state === 'PROCESSING')
  const failedBills = list.filter((b) => b && b.state === 'FAILED')

  const paidAmount = roundCurrency(paidBills.reduce((sum, b) => sum + Number(b.amount || 0), 0))
  const totalAmount = roundCurrency(list.reduce((sum, b) => sum + Number(b.amount || 0), 0))
  const unpaidAmount = roundCurrency(totalAmount - paidAmount)

  let status = 'pending'
  if (list.length && paidBills.length === list.length) {
    status = 'completed'
  } else if (confirmBills.length) {
    status = 'wait_confirm'
  } else if (processingBills.length || initBills.length) {
    status = 'pending'
  } else if (failedBills.length) {
    status = 'failed'
  }

  const firstConfirm = confirmBills[0] || {}
  const lastPayment = paidBills[paidBills.length - 1] || list[list.length - 1] || {}
  const failReasons = [...new Set(failedBills.map((b) => b.fail_reason).filter(Boolean))]
  let failReason = failReasons.join('；')
  if (status === 'failed' && paidAmount > 0) {
    failReason = `部分到账 ¥${paidAmount}，剩余 ¥${unpaidAmount} 未到账${failReason ? `：${failReason}` : ''}`
  }

  return {
    status,
    total_amount: totalAmount,
    paid_amount: paidAmount,
    unpaid_amount: unpaidAmount,
    paid_count: paidBills.length,
    bill_count: list.length,
    need_confirm: confirmBills.length > 0,
    package_info: firstConfirm.package_info || '',
    pending_bills: confirmBills.map((b) => ({
      out_bill_no: b.out_bill_no,
      amount: b.amount,
      package_info: b.package_info || ''
    })),
    payment_no: lastPayment.payment_no || '',
    fail_reason: failReason
  }
}

module.exports = {
  MIN_BILL_AMOUNT,
  DEFAULT_MAX_BILL_AMOUNT,
  MAX_BILLS,
  roundCurrency,
  normalizeMaxAmount,
  requiredBillCount,
  splitAmounts,
  buildOutBillNo,
  planBills,
  mapTransferResult,
  aggregateBills
}

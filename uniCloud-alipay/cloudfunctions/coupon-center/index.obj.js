/**
 * 优惠券中心云对象
 * 功能：可用券查询、下单试算、后台搜人、批量发券
 */

const uniID = require('uni-id-common')
const { assertSuperAdmin } = require('admin-auth')
const couponIssue = require('coupon-issue')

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

async function resolveUid(context, scope = 'coupon-center') {
  const token = context.getUniIdToken()
  if (!token) {
    throw new Error('未获取到token，请先登录')
  }

  try {
    const payload = await context.uniID.checkToken(token)
    if (payload && payload.code === undefined && payload.uid) {
      return payload.uid
    }
    if (payload && payload.code !== undefined && payload.code !== 0) {
      console.warn(`[${scope}] 标准 token 验证失败，尝试解析简单 token`)
    }
  } catch (checkErr) {
    console.warn(`[${scope}] token 验证异常，尝试解析简单 token:`, checkErr.message)
  }

  try {
    const decoded = Buffer.from(token, 'base64').toString('utf-8')
    const parts = decoded.split('_')
    return parts.length >= 1 ? parts[0] : null
  } catch (decodeErr) {
    console.error(`[${scope}] 简单 token 解析失败:`, decodeErr)
    return null
  }
}

function normalizeRole(rawRole, fallback = 'parent') {
  if (Array.isArray(rawRole)) {
    if (rawRole.includes('teacher')) return 'teacher'
    if (rawRole.includes('parent')) return 'parent'
    return rawRole[0] || fallback
  }
  return typeof rawRole === 'string' && rawRole ? rawRole : fallback
}

async function getUserRole(db, uid) {
  const userDoc = await db.collection('uni-id-users')
    .doc(uid)
    .field({ role: true })
    .get()
  return normalizeRole(userDoc.data && userDoc.data[0] && userDoc.data[0].role)
}

/**
 * 幂等补发「登录送券」等可自动发放的活动券。
 * 背景：活动券此前只在 user-login 登录时发放，运营新建/启用活动后，已登录用户必须退出重登
 *      （或大退小程序、删小程序重扫码）才能拿到券。这里让「打开券包」也能补发，无需重新登录。
 * 幂等由 per_user_limit + coupon-openid-claims 保证，重复调用不会多发。
 * @returns {Promise<number>} 本次补发数量（失败按 0 处理，不影响券包查询）
 */
async function tryClaimAutoActivities(db, { uid, role } = {}) {
  if (!uid || !couponIssue.isBizRole(role)) return 0
  try {
    const res = await couponIssue.tryIssueActivities(db, {
      uid,
      role,
      types: couponIssue.AUTO_ISSUE_TYPES,
      sendMessage: true
    })
    const issued = (res && res.issued) || 0
    if (issued > 0) {
      console.log('[coupon-center] 自动补发活动券:', { uid, role, issued })
    } else if (res && res.details && res.details.length) {
      console.log('[coupon-center] 自动补发未发放:', { uid, role, details: res.details })
    }
    return issued
  } catch (e) {
    console.warn('[coupon-center] 自动补发活动券失败（忽略）:', e && (e.message || e))
    return 0
  }
}

function toTs(value) {
  if (value == null || value === '') return 0
  const ts = new Date(value).getTime()
  return Number.isFinite(ts) ? ts : 0
}

/**
 * 判断券模板是否在有效期内。
 * - 空日期 = 永久有效
 * - 结束日若为当天 00:00:00，按当天 23:59:59.999 计（后台 date picker 常见写法）
 */
function isCouponInDate(coupon, now) {
  const validFrom = toTs(coupon && coupon.valid_from)
  let validTo = toTs(coupon && coupon.valid_to)
  if (validTo) {
    const end = new Date(validTo)
    if (end.getHours() === 0 && end.getMinutes() === 0 && end.getSeconds() === 0 && end.getMilliseconds() === 0) {
      validTo = end.getTime() + 24 * 60 * 60 * 1000 - 1
    }
  }
  return (!validFrom || now >= validFrom) && (!validTo || now <= validTo)
}

function isCouponRoleMatch(coupon, userRole) {
  const target = coupon && coupon.target_role
  // 缺省 target_role 视为全员可用，避免旧模板被 DB 条件滤掉
  return !target || target === 'all' || target === userRole
}

function calcCouponDiscount(coupon, originalAmount) {
  let discountAmount = 0
  if (coupon.type === 'amount') {
    discountAmount = Number(coupon.amount || 0)
  } else if (coupon.type === 'discount') {
    const discountRate = Number(coupon.discount || 0)
    if (discountRate <= 0 || discountRate >= 1) {
      throw new Error('优惠券折扣配置错误')
    }
    discountAmount = originalAmount * (1 - discountRate)
  } else {
    throw new Error('不支持的优惠券类型')
  }

  if (!discountAmount || discountAmount <= 0) {
    throw new Error('优惠金额无效')
  }

  return parseFloat(Math.min(discountAmount, originalAmount).toFixed(2))
}

module.exports = {
  _before() {
    const clientInfo = this.getClientInfo()
    this.uniID = uniID.createInstance({
      clientInfo
    })
  },

  /**
   * 优惠券角标：返回「自上次查看后新到账」的未使用券数量
   * 供底边栏/我的页小红点使用，比 getAvailableCoupons 轻量
   * @param {Object} params
   * @param {Number} params.seen_at 上次查看券包的时间戳
   */
  async getBadge(params = {}) {
    try {
      const db = uniCloud.database()
      const uid = await resolveUid(this, 'coupon-center.getBadge')
      if (!uid) {
        return error('登录已过期或token无效')
      }

      const seenAt = Math.max(0, Number(params.seen_at) || 0)
      const baseWhere = { user_id: uid, status: 'unused' }

      // 未使用券通常只有几张，直接取发放时间在内存里比较，避免 timestamp 类型与数字比较的坑
      const listRes = await db.collection('user-coupons')
        .where(baseWhere)
        .field({ issue_time: true })
        .limit(200)
        .get()

      const list = listRes.data || []
      // 未记录查看时间时，全部未使用券都算「新到账」，提示用户去查看
      const pending = seenAt > 0
        ? list.filter((item) => Number(item.issue_time || 0) > seenAt).length
        : list.length

      return success({
        pending,
        available: list.length
      }, 'ok')
    } catch (e) {
      console.error('[coupon-center] 获取优惠券角标失败:', e)
      return error(e.message || '获取优惠券角标失败')
    }
  },

  /**
   * 获取当前登录家长的可用优惠券
   * 场景：家长在下单/支付前，展示可选择的优惠券列表
   */
  async getAvailableCoupons(params = {}) {
    try {
      const db = uniCloud.database()
      const dbCmd = db.command

      const uid = await resolveUid(this, 'coupon-center.getAvailableCoupons')
      if (!uid) {
        return error('登录已过期或token无效')
      }

      const actualRole = await getUserRole(db, uid)
      // 端侧显式传 role 时优先采用（仍按 token uid 查券），避免用户 role 字段异常导致查不到
      const userRole = (params.role === 'teacher' || params.role === 'parent')
        ? params.role
        : actualRole

      console.log('[coupon-center.getAvailableCoupons] uid:', uid, 'userRole:', userRole, 'actualRole:', actualRole)

      // 先幂等补发「登录送券」等活动券：运营新建活动后，用户打开券包即可到账，无需退出重登
      const issued = params.claim_pending === false
        ? 0
        : await tryClaimAutoActivities(db, { uid, role: userRole })

      const now = Date.now()

      // 1）按用户查出未使用券；角色在内存过滤（兼容 role 缺失/历史写错）
      const userCouponsRes = await db.collection('user-coupons')
        .where({
          user_id: uid,
          status: 'unused'
        })
        .get()

      const allUnused = userCouponsRes.data || []
      let userCoupons = allUnused.filter(item => !item.role || item.role === userRole)
      // 若精确角色无结果，保留同用户全部未使用券，后续用模板 target_role 再过滤
      if (userCoupons.length === 0 && allUnused.length > 0) {
        userCoupons = allUnused
        console.log('[coupon-center.getAvailableCoupons] 角色精确匹配为空，回退同用户未使用券:', userCoupons.length)
      } else {
        console.log('[coupon-center.getAvailableCoupons] user_coupons 条数:', userCoupons.length, '/', allUnused.length)
      }

      if (userCoupons.length === 0) {
        return success({
          list: [],
          issued
        }, '暂无可用优惠券')
      }

      const couponIds = [...new Set(userCoupons.map(item => item.coupon_id).filter(Boolean))]
      console.log('[coupon-center.getAvailableCoupons] couponIds:', couponIds)
      if (couponIds.length === 0) {
        return success({
          list: [],
          issued
        }, '暂无可用优惠券')
      }

      // 2）只按 _id 取模板，状态/角色/日期全部在内存判断（避免空字段被 DB 条件误杀）
      const couponsRes = await db.collection('coupons')
        .where({ _id: dbCmd.in(couponIds) })
        .get()

      const couponMap = {}
      ;(couponsRes.data || []).forEach(c => {
        if (c.status && c.status !== 'active') {
          console.log('[coupon-center.getAvailableCoupons] 跳过停用模板:', c._id, c.name, c.status)
          return
        }
        if (!isCouponRoleMatch(c, userRole)) {
          const ownedByRole = allUnused.some(uc =>
            uc.coupon_id === c._id && (!uc.role || uc.role === userRole)
          )
          if (!ownedByRole) {
            console.log('[coupon-center.getAvailableCoupons] 跳过角色不匹配模板:', c._id, c.target_role, 'need', userRole)
            return
          }
        }
        if (!isCouponInDate(c, now)) {
          console.log('[coupon-center.getAvailableCoupons] 跳过不在有效期模板:', c._id, c.valid_from, c.valid_to)
          return
        }
        couponMap[c._id] = c
      })

      console.log('[coupon-center.getAvailableCoupons] 命中的券模板数量:', Object.keys(couponMap).length)

      const list = userCoupons
        .filter(uc => couponMap[uc.coupon_id])
        .map(uc => {
          const tpl = couponMap[uc.coupon_id]
          return {
            _id: uc._id,
            coupon_id: uc.coupon_id,
            name: tpl.name,
            description: tpl.description,
            type: tpl.type,
            amount: tpl.amount,
            discount: tpl.discount,
            min_spend: tpl.min_spend,
            valid_from: tpl.valid_from,
            valid_to: tpl.valid_to,
            target_role: tpl.target_role,
            source: uc.source,
            status: uc.status,
            issue_time: uc.issue_time
          }
        })

      console.log('[coupon-center.getAvailableCoupons] 最终可用优惠券数量:', list.length)

      return success({
        list,
        issued
      }, '查询成功')
    } catch (e) {
      console.error('[coupon-center] 获取可用优惠券失败:', e)
      return error(e.message || '获取优惠券失败')
    }
  },

  /**
   * 幂等补发当前用户可自动发放的活动券（登录送券等）
   * 供 App 回到前台、券包页打开时调用；重复调用不会多发。
   * @param {Object} params
   * @param {String} [params.role] teacher|parent
   */
  async claimMyCoupons(params = {}) {
    try {
      const db = uniCloud.database()
      const uid = await resolveUid(this, 'coupon-center.claimMyCoupons')
      if (!uid) {
        return error('登录已过期或token无效')
      }
      const actualRole = await getUserRole(db, uid)
      const userRole = (params.role === 'teacher' || params.role === 'parent')
        ? params.role
        : actualRole
      const issued = await tryClaimAutoActivities(db, { uid, role: userRole })
      return success({ issued }, issued > 0 ? `已到账 ${issued} 张优惠券` : '暂无待领取优惠券')
    } catch (e) {
      console.error('[coupon-center] 补发活动券失败:', e)
      return error(e.message || '补发优惠券失败')
    }
  },

  /**
   * 试算某张优惠券在指定预约上的优惠金额
   * 不修改数据库，仅返回 originalAmount / discountAmount / payableAmount
   * @param {Object} params
   * @param {String} params.appointment_id 预约ID
   * @param {String} params.user_coupon_id 用户优惠券记录ID（user-coupons._id）
   */
  async previewForAppointment(params = {}) {
    const { appointment_id, user_coupon_id } = params

    try {
      const db = uniCloud.database()

      const token = this.getUniIdToken()
      if (!token) {
        return error('未获取到token，请先登录')
      }

      if (!appointment_id) {
        return error('预约ID不能为空')
      }

      if (!user_coupon_id) {
        return error('优惠券记录ID不能为空')
      }

      // 兼容标准 uni-id token 与简单 token 的 uid 解析逻辑
      let uid
      try {
        const payload = await this.uniID.checkToken(token)

        // 情况1：标准 uni-id token 验证成功
        if (payload && payload.code === undefined && payload.uid) {
          uid = payload.uid
        } else if (payload && payload.code !== undefined && payload.code !== 0) {
          // 情况2：标准 token 验证失败，尝试按简单 token 解析
          console.warn('[coupon-center.previewForAppointment] 标准 token 验证失败，尝试解析简单 token')
          try {
            const decoded = Buffer.from(token, 'base64').toString('utf-8')
            const parts = decoded.split('_')
            uid = parts.length >= 1 ? parts[0] : null
          } catch (decodeErr) {
            console.error('[coupon-center.previewForAppointment] 简单 token 解析失败:', decodeErr)
            uid = null
          }
        } else {
          // payload 格式异常，同样尝试简单 token
          console.warn('[coupon-center.previewForAppointment] payload 异常，尝试解析简单 token')
          try {
            const decoded = Buffer.from(token, 'base64').toString('utf-8')
            const parts = decoded.split('_')
            uid = parts.length >= 1 ? parts[0] : null
          } catch (decodeErr) {
            console.error('[coupon-center.previewForAppointment] 简单 token 解析失败:', decodeErr)
            uid = null
          }
        }
      } catch (checkErr) {
        console.warn('[coupon-center.previewForAppointment] token 验证异常，尝试解析简单 token:', checkErr.message)
        try {
          const decoded = Buffer.from(token, 'base64').toString('utf-8')
          const parts = decoded.split('_')
          uid = parts.length >= 1 ? parts[0] : null
        } catch (decodeErr) {
          console.error('[coupon-center.previewForAppointment] 简单 token 解析失败:', decodeErr)
          uid = null
        }
      }

      if (!uid) {
        console.error('[coupon-center.previewForAppointment] 无法从 token 中获取 uid，token 前 20 字符:', token.substring(0, 20))
        return error('登录已过期或token无效')
      }

      // 查询预约信息，确认是当前家长的预约
      const appointmentDoc = await db.collection('appointments')
        .doc(appointment_id)
        .get()

      if (!appointmentDoc.data || appointmentDoc.data.length === 0) {
        return error('预约不存在')
      }

      const appointment = appointmentDoc.data[0]
      if (appointment.parent_id !== uid) {
        return error('无权使用该预约的优惠券')
      }

      // 只对未支付的课程费订单进行优惠
      if (appointment.parent_paid) {
        return error('该预约已支付，无法再使用优惠券')
      }

      const originalAmount = Number(appointment.total_amount || appointment.amount || 0)
      if (!originalAmount || isNaN(originalAmount) || originalAmount <= 0) {
        return error('预约金额异常，无法使用优惠券')
      }

      // 查询用户优惠券记录
      const userCouponDoc = await db.collection('user-coupons')
        .doc(user_coupon_id)
        .get()

      if (!userCouponDoc.data || userCouponDoc.data.length === 0) {
        return error('优惠券不存在或已失效')
      }

      const userCoupon = userCouponDoc.data[0]

      if (userCoupon.user_id !== uid) {
        return error('无权使用该优惠券')
      }
      if (userCoupon.role && userCoupon.role !== 'parent') {
        console.warn('[coupon-center.previewForAppointment] user-coupon.role 非 parent，继续按模板校验:', userCoupon.role)
      }

      if (userCoupon.status !== 'unused') {
        return error('该优惠券已使用或已失效')
      }

      // 查询券模板
      const couponDoc = await db.collection('coupons')
        .doc(userCoupon.coupon_id)
        .get()

      if (!couponDoc.data || couponDoc.data.length === 0) {
        return error('优惠券模板不存在')
      }

      const coupon = couponDoc.data[0]
      const now = Date.now()

      if (coupon.status && coupon.status !== 'active') {
        return error('该优惠券活动已结束')
      }

      if (!isCouponRoleMatch(coupon, 'parent')) {
        return error('该优惠券仅限指定角色使用')
      }

      if (!isCouponInDate(coupon, now)) {
        const fromTs = toTs(coupon.valid_from)
        return error(fromTs && now < fromTs ? '该优惠券尚未生效' : '该优惠券已过期')
      }

      // 检查使用门槛
      const minSpend = Number(coupon.min_spend || 0)
      if (minSpend > 0 && originalAmount < minSpend) {
        return error(`订单金额未达到使用门槛，需满¥${minSpend.toFixed(2)} 才可使用`)
      }

      // 计算优惠金额
      let discountAmount = 0
      if (coupon.type === 'amount') {
        discountAmount = Number(coupon.amount || 0)
      } else if (coupon.type === 'discount') {
        const discountRate = Number(coupon.discount || 0)
        if (discountRate <= 0 || discountRate >= 1) {
          return error('优惠券折扣配置错误')
        }
        discountAmount = originalAmount * (1 - discountRate)
      } else {
        return error('不支持的优惠券类型')
      }

      if (!discountAmount || discountAmount <= 0) {
        return error('优惠金额无效')
      }

      if (discountAmount > originalAmount) {
        discountAmount = originalAmount
      }

      const payableAmount = parseFloat((originalAmount - discountAmount).toFixed(2))

      return success({
        appointment_id,
        user_coupon_id,
        coupon_id: coupon._id,
        originalAmount,
        discountAmount: parseFloat(discountAmount.toFixed(2)),
        payableAmount,
        couponName: coupon.name,
        description: coupon.description,
        min_spend: minSpend
      }, '试算成功')
    } catch (e) {
      console.error('[coupon-center] 试算优惠券失败:', e)
      return error(e.message || '试算优惠失败')
    }
  },

  /**
   * 试算教师信息费优惠券。
   * @param {Object} params
   * @param {Number} params.amount 信息费原价（元）
   * @param {String} params.user_coupon_id 用户优惠券记录ID
   */
  async previewForInfoFee(params = {}) {
    const { amount, user_coupon_id } = params

    try {
      const db = uniCloud.database()
      const originalAmount = Number(amount || 0)

      if (!originalAmount || isNaN(originalAmount) || originalAmount <= 0) {
        return error('信息费金额异常，无法使用优惠券')
      }
      if (!user_coupon_id) {
        return error('优惠券记录ID不能为空')
      }

      const uid = await resolveUid(this, 'coupon-center.previewForInfoFee')
      if (!uid) {
        return error('登录已过期或token无效')
      }

      const userRole = await getUserRole(db, uid)
      if (userRole !== 'teacher') {
        return error('仅教师可使用信息费优惠券')
      }

      const userCouponDoc = await db.collection('user-coupons').doc(user_coupon_id).get()
      if (!userCouponDoc.data || userCouponDoc.data.length === 0) {
        return error('优惠券不存在或已失效')
      }

      const userCoupon = userCouponDoc.data[0]
      if (userCoupon.user_id !== uid) {
        return error('无权使用该优惠券')
      }
      if (userCoupon.role && userCoupon.role !== 'teacher') {
        console.warn('[coupon-center.previewForInfoFee] user-coupon.role 非 teacher，继续按模板校验:', userCoupon.role)
      }
      if (userCoupon.status !== 'unused') {
        return error('该优惠券已使用或已失效')
      }

      const couponDoc = await db.collection('coupons').doc(userCoupon.coupon_id).get()
      if (!couponDoc.data || couponDoc.data.length === 0) {
        return error('优惠券模板不存在')
      }

      const coupon = couponDoc.data[0]
      const now = Date.now()
      if (coupon.status && coupon.status !== 'active') {
        return error('该优惠券活动已结束')
      }
      if (!isCouponRoleMatch(coupon, 'teacher')) {
        return error('该优惠券仅限指定角色使用')
      }
      if (!isCouponInDate(coupon, now)) {
        const fromTs = toTs(coupon.valid_from)
        return error(fromTs && now < fromTs ? '该优惠券尚未生效' : '该优惠券已过期')
      }

      const minSpend = Number(coupon.min_spend || 0)
      if (minSpend > 0 && originalAmount < minSpend) {
        return error(`信息费金额未达到使用门槛，需满¥${minSpend.toFixed(2)} 才可使用`)
      }

      const discountAmount = calcCouponDiscount(coupon, originalAmount)
      const payableAmount = parseFloat((originalAmount - discountAmount).toFixed(2))

      return success({
        user_coupon_id,
        coupon_id: coupon._id,
        originalAmount: parseFloat(originalAmount.toFixed(2)),
        discountAmount,
        payableAmount,
        couponName: coupon.name,
        description: coupon.description,
        min_spend: minSpend
      }, '试算成功')
    } catch (e) {
      console.error('[coupon-center] 试算信息费优惠券失败:', e)
      return error(e.message || '试算优惠失败')
    }
  },

  /**
   * 后台发券：按昵称 / 用户名 / 手机号 / 用户ID 搜索用户
   * @param {{ keyword: string, role?: string, limit?: number, isAdmin?: boolean }} params
   */
  async adminSearchUsers(params = {}) {
    const {
      keyword = '',
      role = '',
      limit = 30,
      isAdmin = false
    } = params

    if (!isAdmin) {
      return error('无权访问')
    }
    try {
      // 发券/搜人：仅超管（不开放给审核员）
      await assertSuperAdmin(this)
    } catch (e) {
      return error(e.message || '无权访问')
    }

    const kw = String(keyword || '').trim()
    if (!kw) {
      return error('请输入搜索关键字')
    }

    const db = uniCloud.database()
    const dbCmd = db.command
    const size = Math.min(50, Math.max(1, parseInt(limit, 10) || 30))
    const expectRole = normalizeRole(role, '')
    const queryRe = new RegExp(kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')

    try {
      const userRes = await db.collection('uni-id-users')
        .where(dbCmd.or([
          { _id: kw },
          { nickname: queryRe },
          { username: queryRe },
          { mobile: queryRe },
          { 'parent_info.real_name': queryRe },
          { 'parent_info.student_name': queryRe }
        ]))
        .field({
          _id: true,
          nickname: true,
          username: true,
          mobile: true,
          role: true,
          parent_info: true
        })
        .limit(Math.max(size * 3, 60))
        .get()

      let list = userRes.data || []

      // 教师展示名补充
      if (expectRole !== 'parent') {
        try {
          const profileRes = await db.collection('teacher-profiles')
            .where(dbCmd.or([
              { display_name: queryRe },
              { real_name: queryRe },
              { contact_mobile: queryRe }
            ]))
            .field({ teacher_id: true, display_name: true, contact_mobile: true })
            .limit(size)
            .get()
          const profiles = profileRes.data || []
          const existIds = new Set(list.map((u) => u._id))
          const missingIds = profiles
            .map((p) => p.teacher_id)
            .filter((id) => id && !existIds.has(id))
          if (missingIds.length) {
            const extraRes = await db.collection('uni-id-users')
              .where({ _id: dbCmd.in(missingIds) })
              .field({
                _id: true,
                nickname: true,
                username: true,
                mobile: true,
                role: true,
                parent_info: true
              })
              .limit(size)
              .get()
            const profileMap = {}
            profiles.forEach((p) => {
              if (p.teacher_id) profileMap[p.teacher_id] = p
            })
            ;(extraRes.data || []).forEach((u) => {
              const p = profileMap[u._id]
              if (p && !u.nickname && p.display_name) u.nickname = p.display_name
              if (p && !u.mobile && p.contact_mobile) u.mobile = p.contact_mobile
              if (!u.role) u.role = 'teacher'
              list.push(u)
            })
          }
        } catch (profileErr) {
          console.warn('[coupon-center.adminSearchUsers] teacher-profiles 补充失败:', profileErr)
        }
      }

      if (expectRole === 'parent' || expectRole === 'teacher') {
        const filtered = list.filter((u) => normalizeRole(u.role, '') === expectRole)
        list = filtered.length ? filtered : list
      }

      const rows = list.slice(0, size).map((u) => {
        const roleText = normalizeRole(u.role, '')
        const parentName = u.parent_info && (u.parent_info.real_name || u.parent_info.student_name)
        return {
          _id: u._id,
          nickname: u.nickname || '',
          username: u.username || '',
          mobile: u.mobile || (u.parent_info && u.parent_info.phone) || '',
          role: roleText,
          role_text: roleText === 'teacher' ? '教师' : roleText === 'parent' ? '家长' : (roleText || '未知'),
          display_name: u.nickname || parentName || u.username || u._id,
          parent_real_name: (u.parent_info && u.parent_info.real_name) || ''
        }
      })

      return success({ list: rows, total: rows.length }, 'ok')
    } catch (e) {
      console.error('[coupon-center.adminSearchUsers] failed:', e)
      return error(e.message || '搜索用户失败')
    }
  },

  /**
   * 后台预览发券人数（按指定用户 / 角色 / 活动）
   */
  async adminPreviewIssue(params = {}) {
    if (!params.isAdmin) {
      return error('无权访问')
    }
    try {
      await assertSuperAdmin(this)
    } catch (e) {
      return error(e.message || '无权访问')
    }

    try {
      const db = uniCloud.database()
      const mode = params.mode || 'users'
      const role = couponIssue.normalizeRole(params.role, 'parent')
      let couponId = String(params.coupon_id || '').trim()
      let activity = null
      const warnings = []

      if (mode === 'activity' && params.activity_id) {
        const actDoc = await db.collection('coupon-activities').doc(params.activity_id).get()
        activity = actDoc.data && actDoc.data[0]
        if (!activity) {
          return error('优惠活动不存在')
        }
        couponId = activity.coupon_id
        if (activity.status !== 'active') {
          warnings.push('该活动当前为停用状态，补发仍可执行，但新用户不会自动领取')
        }
      }

      if (!couponId && mode !== 'users') {
        return error('请选择优惠券模板')
      }

      const couponMap = couponId ? await couponIssue.getCouponMap(db, [couponId]) : {}
      const coupon = couponMap[couponId]
      if (couponId && !coupon) {
        return error('优惠券模板不存在')
      }
      if (coupon && coupon.status && coupon.status !== 'active') {
        warnings.push('优惠券模板已停用，无法发放')
      }

      let targetCount = 0
      if (mode === 'users') {
        const ids = Array.isArray(params.user_ids) ? params.user_ids.filter(Boolean) : []
        targetCount = ids.length
      } else if (mode === 'activity' && activity) {
        const targetRole = activity.target_role || role || 'all'
        targetCount = await couponIssue.countUsersByRole(db, targetRole)
      } else {
        targetCount = await couponIssue.countUsersByRole(db, role || 'all')
      }

      let issuedAlready = 0
      if (activity && activity._id) {
        issuedAlready = await couponIssue.countActivityIssued(db, activity._id)
      }

      return success({
        mode,
        target_count: targetCount,
        coupon_id: couponId,
        coupon_name: coupon ? coupon.name : '',
        activity_id: activity ? activity._id : '',
        activity_name: activity ? activity.name : '',
        activity_type: activity ? activity.type : '',
        target_role: activity ? (activity.target_role || 'all') : role,
        issued_already: issuedAlready,
        total_stock: activity ? activity.total_stock : -1,
        warnings
      }, 'ok')
    } catch (e) {
      console.error('[coupon-center.adminPreviewIssue] failed:', e)
      return error(e.message || '预览失败')
    }
  },

  /**
   * 后台批量发券
   * mode=users：指定用户
   * mode=role：按角色分页发放
   * mode=activity：按活动补发（给尚未领取该活动券的对应用户）
   */
  async adminBatchIssue(params = {}) {
    if (!params.isAdmin) {
      return error('无权访问')
    }
    try {
      await assertSuperAdmin(this)
    } catch (e) {
      return error(e.message || '无权访问')
    }

    try {
      const db = uniCloud.database()
      const mode = params.mode || 'users'
      const skipExisting = params.skip_existing !== false
      const sendMessage = params.send_message !== false
      const skip = Math.max(0, parseInt(params.skip, 10) || 0)
      const limit = Math.min(
        couponIssue.PAGE_SIZE_MAX,
        Math.max(1, parseInt(params.limit, 10) || couponIssue.PAGE_SIZE_MAX)
      )
      const remark = String(params.remark || '').trim()

      let activity = null
      let couponId = String(params.coupon_id || '').trim()
      let source = mode === 'activity' ? 'system' : 'manual'
      let issueRole = couponIssue.normalizeRole(params.role, 'parent')

      if (mode === 'activity') {
        if (!params.activity_id) {
          return error('请选择优惠活动')
        }
        const actDoc = await db.collection('coupon-activities').doc(params.activity_id).get()
        activity = actDoc.data && actDoc.data[0]
        if (!activity) {
          return error('优惠活动不存在')
        }
        couponId = activity.coupon_id
        issueRole = activity.target_role || issueRole
        source = 'system'
      }

      if (!couponId) {
        return error('请选择优惠券模板')
      }

      const couponMap = await couponIssue.getCouponMap(db, [couponId])
      const coupon = couponMap[couponId]
      if (!coupon) {
        return error('优惠券模板不存在')
      }
      if (coupon.status && coupon.status !== 'active') {
        return error('该优惠券模板已停用，无法发放')
      }

      let remainingStock = -1
      if (activity) {
        const stock = Number(activity.total_stock)
        if (stock > 0) {
          const used = await couponIssue.countActivityIssued(db, activity._id)
          remainingStock = Math.max(0, stock - used)
          if (remainingStock <= 0) {
            return success({
              issued: 0,
              skipped: 0,
              failed: 0,
              processed: 0,
              next_skip: skip,
              done: true,
              remaining_stock: 0
            }, '活动库存已用完')
          }
        }
      }

      let users = []
      let nextSkip = skip
      let done = true
      let rawCount = 0

      if (mode === 'users') {
        const userIds = Array.isArray(params.user_ids) ? params.user_ids : []
        if (!userIds.length) {
          return error('请选择要发放的用户')
        }
        if (userIds.length > couponIssue.USER_IDS_MAX) {
          return error(`单次最多选择 ${couponIssue.USER_IDS_MAX} 人，请分批发放`)
        }
        users = await couponIssue.loadUsersByIds(db, userIds)
        if (!users.length) {
          return error('未找到有效用户')
        }
        users = users.filter((u) => couponIssue.isBizRole(u.role))
        done = true
      } else {
        const page = await couponIssue.listUsersByRole(db, {
          role: issueRole || 'all',
          skip,
          limit
        })
        users = page.list
        nextSkip = page.next_skip
        rawCount = page.raw_count
        done = rawCount < page.page_size
      }

      const finalRemark = remark || (activity
        ? `活动：${activity.name}（${couponIssue.typeLabel(activity.type)}）`
        : '后台批量发放')

      const result = await couponIssue.issueToUserList(db, {
        users,
        coupon,
        activity,
        source,
        remark: finalRemark,
        skipExistingUnused: skipExisting,
        sendMessage,
        remainingStock
      })

      return success({
        issued: result.issued,
        skipped: result.skipped,
        failed: result.failed,
        processed: users.length,
        next_skip: nextSkip,
        done,
        remaining_stock: result.remainingStock,
        coupon_name: coupon.name
      }, `本次发放 ${result.issued} 张`)
    } catch (e) {
      console.error('[coupon-center.adminBatchIssue] failed:', e)
      return error(e.message || '批量发放失败')
    }
  }
}



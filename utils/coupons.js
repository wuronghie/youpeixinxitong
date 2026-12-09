/**
 * 优惠券客户端读取：服务端会在查询前幂等补发活动券，这里负责缓存与到账提示
 */

const PENDING_KEY = 'just_issued_coupons'
const CACHE_KEY = 'cached_available_coupons'

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

// 券数据变化后立即失效本地缓存，避免列表仍显示旧结果
export function invalidateCouponCache() {
  uni.removeStorageSync(CACHE_KEY)
  uni.removeStorageSync(PENDING_KEY)
}

export function persistIssuedCoupons({ count = 0, names = [], role = '' } = {}) {
  if (!count) return
  uni.removeStorageSync(CACHE_KEY)
  uni.setStorageSync(PENDING_KEY, {
    at: Date.now(),
    count,
    names: Array.isArray(names) ? names : [],
    role
  })
}

export function getPendingIssuedCoupons() {
  const data = uni.getStorageSync(PENDING_KEY)
  if (!data || !data.at) return null
  if (Date.now() - data.at > 5 * 60 * 1000) {
    uni.removeStorageSync(PENDING_KEY)
    return null
  }
  return data
}

export function getCachedAvailableCoupons(role) {
  const cache = uni.getStorageSync(CACHE_KEY)
  if (!cache || cache.role !== role || !Array.isArray(cache.list)) return []
  if (Date.now() - (cache.at || 0) > 2 * 60 * 1000) return []
  return cache.list
}

/**
 * 拉取可用券。
 * 服务端 getAvailableCoupons 会先幂等补发「登录送券」等活动券，因此这里既拿到最新列表，
 * 也能拿到本次新到账数量（issued），不需要用户退出重登或大退小程序。
 * @returns {Promise<{list: Array, message: string, waiting: boolean, issued: number}>}
 */
export async function fetchAvailableCoupons(role) {
  const couponCenter = uniCloud.importObject('coupon-center', { customUI: true })
  const pending = getPendingIssuedCoupons()
  const waiting = !!(pending && (!pending.role || pending.role === role) && pending.count > 0)
  const attempts = waiting ? 4 : 1
  let list = []
  let message = ''
  let issued = 0

  for (let i = 0; i < attempts; i++) {
    if (i > 0) {
      await sleep(400 * i)
    }
    const res = await couponCenter.getAvailableCoupons({ role })
    if (res && res.code === 0 && res.data && Array.isArray(res.data.list)) {
      list = res.data.list
      issued += Number(res.data.issued || 0)
      if (list.length) break
    } else if (res && res.message) {
      message = res.message
    }
  }

  if (issued > 0) {
    // 新券已到账，清掉「正在到账」标记与旧缓存
    uni.removeStorageSync(PENDING_KEY)
  }
  if (list.length) {
    uni.removeStorageSync(PENDING_KEY)
    uni.setStorageSync(CACHE_KEY, { role, list, at: Date.now() })
  } else if (issued > 0) {
    uni.removeStorageSync(CACHE_KEY)
  }

  return { list, message, waiting, issued }
}

/**
 * 回到前台/进入券包时补发活动券（幂等，不会多发）
 * @returns {Promise<number>} 本次到账数量
 */
export async function claimPendingCoupons(role) {
  try {
    const couponCenter = uniCloud.importObject('coupon-center', { customUI: true })
    const res = await couponCenter.claimMyCoupons({ role })
    if (res && res.code === 0 && res.data) {
      const issued = Number(res.data.issued || 0)
      if (issued > 0) invalidateCouponCache()
      return issued
    }
  } catch (e) {
    console.warn('[coupons] claim pending failed:', e)
  }
  return 0
}

export function prefetchAvailableCoupons(role) {
  if (role !== 'parent' && role !== 'teacher') return
  setTimeout(() => {
    fetchAvailableCoupons(role).catch((err) => {
      console.warn('[coupons] prefetch failed:', err)
    })
  }, 400)
}

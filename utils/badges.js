/**
 * 统一角标中心：聊天未读 / 系统通知未读 / 优惠券新到账
 *
 * 单一数据源：底边栏、我的页、券包页都订阅这里，避免各处各拉一遍导致数字不一致。
 * 刷新时机：App 回前台、任意带底边栏页面挂载、收到推送、已读后主动刷新。
 * 查看后消失：券包页 -> markBadgesSeen('coupon')；系统消息页 -> markBadgesSeen('system')。
 */

const STATE_KEY = 'app_badges'
const COUPON_SEEN_KEY = 'coupon_badge_seen_at'
const MIN_INTERVAL = 3000

const state = {
  chat: 0,
  system: 0,
  coupon: 0,
  updated_at: 0
}

let inFlight = null
const listeners = new Set()

function log(...args) {
  console.log('[badges]', ...args)
}

function readState() {
  try {
    const cached = uni.getStorageSync(STATE_KEY)
    if (cached && typeof cached === 'object') {
      state.chat = Math.max(0, Number(cached.chat) || 0)
      state.system = Math.max(0, Number(cached.system) || 0)
      state.coupon = Math.max(0, Number(cached.coupon) || 0)
      state.updated_at = Number(cached.updated_at) || 0
    }
  } catch (e) {
    // ignore
  }
  return { ...state }
}

function persist() {
  try {
    uni.setStorageSync(STATE_KEY, { ...state })
  } catch (e) {
    // ignore
  }
}

function notify(source) {
  const snapshot = { ...state, source }
  const total = state.chat + state.system + state.coupon
  try {
    uni.setStorageSync('chat_unread_count', state.chat)
  } catch (e) {
    // ignore
  }
  persist()
  log('分发角标', snapshot, 'total=', total)
  listeners.forEach((fn) => {
    try {
      fn(snapshot)
    } catch (e) {
      console.warn('[badges] 监听执行失败:', e)
    }
  })
  try {
    uni.$emit('app:badges', snapshot)
  } catch (e) {
    // ignore
  }
}

export function getBadges() {
  return { ...state }
}

export function onBadges(handler) {
  if (typeof handler !== 'function') return
  listeners.add(handler)
}

export function offBadges(handler) {
  if (!handler) return
  listeners.delete(handler)
}

export function setBadge(key, value) {
  if (!(key in state)) return
  const n = Math.max(0, Number(value) || 0)
  if (state[key] === n) return
  state[key] = n
  state.updated_at = Date.now()
  notify(key)
}

export function getCouponSeenAt() {
  try {
    return Math.max(0, Number(uni.getStorageSync(COUPON_SEEN_KEY) || 0))
  } catch (e) {
    return 0
  }
}

/**
 * 退出登录/切换账号时清空内存角标，避免红点残留到下一个账号
 */
export function resetBadges() {
  state.chat = 0
  state.system = 0
  state.coupon = 0
  state.updated_at = 0
  notify('reset')
}

/**
 * 标记某类角标已查看：本地立即清零，避免等服务端返回期间还亮着
 * @param {'coupon'|'system'} key
 */
export function markBadgesSeen(key) {
  if (key === 'coupon') {
    try {
      uni.setStorageSync(COUPON_SEEN_KEY, Date.now())
    } catch (e) {
      // ignore
    }
  }
  if (key === 'coupon' || key === 'system') {
    setBadge(key, 0)
  }
}

function getStoredRole() {
  try {
    const info = uni.getStorageSync('userInfo') || {}
    const raw = info.role
    const list = Array.isArray(raw) ? raw : [raw]
    if (list.includes('teacher')) return 'teacher'
    if (list.includes('parent')) return 'parent'
    return ''
  } catch (e) {
    return ''
  }
}

async function fetchChat(role) {
  if (!role) return null
  const chatSend = uniCloud.importObject('chat-send', { customUI: true })
  const res = await chatSend.pollUpdates({ mode: 'badge' })
  if (res && res.code === 0) {
    return Math.max(0, Number(res.data && res.data.unreadMessages) || 0)
  }
  return null
}

async function fetchSystem(role) {
  if (!role) return null
  const name = role === 'teacher' ? 'teacher-message' : 'user-message'
  const obj = uniCloud.importObject(name, { customUI: true })
  const res = await obj.getUnreadCount()
  if (res && res.code === 0) {
    return Math.max(0, Number(res.data && res.data.unread) || 0)
  }
  return null
}

async function fetchCoupon() {
  const couponCenter = uniCloud.importObject('coupon-center', { customUI: true })
  const res = await couponCenter.getBadge({ seen_at: getCouponSeenAt() })
  if (res && res.code === 0) {
    return Math.max(0, Number(res.data && res.data.pending) || 0)
  }
  return null
}

/**
 * 刷新角标。单项失败保留原值，不把角标刷成 0（旧实现失败即清零，红点会莫名消失）
 * @param {Object} options
 * @param {String} [options.role] parent|teacher，缺省读本地角色
 * @param {Boolean} [options.force] 忽略最小间隔
 * @param {String} [options.only] chat|system|coupon，只刷某一项
 * @returns {Promise<Object>} 角标快照
 */
export function refreshBadges({ role, force = false, only = '' } = {}) {
  const targetRole = role || getStoredRole()
  if (!targetRole) return Promise.resolve(getBadges())
  if (!uni.getStorageSync('uni_id_token')) return Promise.resolve(getBadges())

  if (inFlight) return inFlight
  if (!force && Date.now() - state.updated_at < MIN_INTERVAL && state.updated_at > 0) {
    return Promise.resolve(getBadges())
  }

  readState()

  inFlight = (async () => {
    const tasks = []
    if (!only || only === 'chat') {
      tasks.push(
        fetchChat(targetRole)
          .then((n) => { if (n !== null) state.chat = n })
          .catch((e) => console.warn('[badges] 刷新聊天未读失败:', e))
      )
    }
    if (!only || only === 'system') {
      tasks.push(
        fetchSystem(targetRole)
          .then((n) => { if (n !== null) state.system = n })
          .catch((e) => console.warn('[badges] 刷新系统通知失败:', e))
      )
    }
    if (!only || only === 'coupon') {
      tasks.push(
        fetchCoupon()
          .then((n) => { if (n !== null) state.coupon = n })
          .catch((e) => console.warn('[badges] 刷新优惠券角标失败:', e))
      )
    }
    await Promise.all(tasks)
    state.updated_at = Date.now()
    notify('refresh')
    return getBadges()
  })()

  const done = inFlight.finally(() => {
    inFlight = null
  })
  inFlight = done
  return done
}

/**
 * 收到推送时先本地 +1，保证红点立刻出现，再异步对齐服务端
 * @param {'chat'|'system'|'coupon'} key
 */
export function hintBadge(key) {
  if (!(key in state)) return
  if (key === 'coupon') {
    // 优惠券数量以服务端为准，这里只负责尽快去拉
    refreshBadges({ only: 'coupon', force: true })
    return
  }
  setBadge(key, state[key] + 1)
  refreshBadges({ only: key, force: true })
}

readState()

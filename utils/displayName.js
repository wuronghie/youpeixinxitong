/**
 * 展示名称解析
 * 微信授权接口已不再返回真实昵称，uni-id 常写入「微信用户」等占位值，
 * 展示层必须过滤占位值，否则真实姓名永远被盖住。
 */

const PLACEHOLDER_NAMES = ['微信用户', '用户', '家长', '家长用户', '游客', '老师', '教师', '未命名教师', '未命名']

export function isPlaceholderName(value) {
  const name = String(value || '').trim()
  if (!name) return true
  return PLACEHOLDER_NAMES.includes(name)
}

/**
 * 取第一个非占位名称
 */
export function pickRealName(...candidates) {
  for (const item of candidates) {
    if (!isPlaceholderName(item)) return String(item).trim()
  }
  return ''
}

/**
 * 手机号脱敏：138****1234
 */
export function maskPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '')
  if (digits.length !== 11) return ''
  return `${digits.slice(0, 3)}****${digits.slice(-4)}`
}

/**
 * 按优先级解析展示名
 * real_name > nickname > wx_nickname > 脱敏手机号 > fallback
 * @param {Object} options
 * @param {String[]} options.names 名称候选（按优先级）
 * @param {String} options.phone 手机号（兜底展示脱敏号）
 * @param {String} options.fallback 全部为空时的兜底文案
 */
export function resolveDisplayName({ names = [], phone = '', fallback = '' } = {}) {
  const name = pickRealName(...names)
  if (name) return name
  const masked = maskPhone(phone)
  if (masked) return masked
  return fallback
}

/**
 * 消费「待处理邀请码」
 *
 * 扫码/分享进入时邀请码只写在本地 pending_invite_code，此前仅在「登录成功」分支里消费。
 * 已登录用户扫码、或登录后又用别的方式进入，邀请码会一直躺在本地不生效，
 * 表现出来就是「邀请券必须删掉小程序重新扫码才发」。
 * acceptInvite 本身幂等（已绑定会补发邀请券），这里在回到前台/打开券包时补一次即可。
 */

import { invalidateCouponCache } from '@/utils/coupons.js'

export async function consumePendingInviteCode() {
  const code = uni.getStorageSync('pending_invite_code')
  if (!code) return 0

  const token = uni.getStorageSync('uni_id_token')
  const userInfo = uni.getStorageSync('userInfo') || {}
  const role = userInfo.role
  if (!token || !userInfo.uid || (role !== 'parent' && role !== 'teacher')) {
    // 未登录时保留邀请码，等登录页消费
    return 0
  }

  try {
    const inviteCenter = uniCloud.importObject('invite-center', { customUI: true })
    const res = await inviteCenter.acceptInvite({ invite_code: String(code).trim().toUpperCase() })
    // 拿到服务端响应（无论成功失败）都清掉，避免每次回前台重复请求
    uni.removeStorageSync('pending_invite_code')
    if (res && res.code === 0) {
      const issued = Number((res.data && res.data.issued_count) || 0)
      if (issued > 0) {
        invalidateCouponCache()
        console.log('[pendingInvite] 邀请券已到账:', issued)
      }
      return issued
    }
    console.warn('[pendingInvite] 邀请码绑定失败:', res && res.message)
  } catch (e) {
    // 网络异常时保留邀请码，下次再试
    console.warn('[pendingInvite] 消费邀请码异常:', e && (e.message || e))
  }
  return 0
}

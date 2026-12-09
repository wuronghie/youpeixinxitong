/**
 * 优惠券返还：试课失败 / 退款时，把已使用的券恢复给用户。
 * 试课费与信息费都用券支付，两条退款链路共用这一份逻辑。
 */

/**
 * 恢复一张已使用的优惠券。
 * 券模板已过期则恢复为 expired，避免用户拿到无法使用的券。
 *
 * @param {Object} db uniCloud database 实例
 * @param {String} userCouponId user-coupons 记录 ID
 * @param {String} [remark] 备注（写入 user-coupons.remark）
 * @returns {Promise<{restored: boolean, status?: string, skipped?: boolean, message?: string}>}
 */
async function restoreUserCoupon(db, userCouponId, remark) {
  if (!userCouponId) return { restored: false, skipped: true }
  try {
    const couponDoc = await db.collection('user-coupons').doc(userCouponId).get()
    const userCoupon = couponDoc.data && couponDoc.data[0]
    if (!userCoupon) return { restored: false, message: '优惠券记录不存在' }
    if (userCoupon.status !== 'used') {
      return { restored: false, skipped: true, status: userCoupon.status }
    }

    let nextStatus = 'unused'
    try {
      const tplDoc = await db.collection('coupons').doc(userCoupon.coupon_id).get()
      const template = tplDoc.data && tplDoc.data[0]
      if (template && template.valid_to && Number(template.valid_to) < Date.now()) {
        nextStatus = 'expired'
      }
    } catch (e) {
      console.warn('[restoreUserCoupon] 读取券模板失败，按可用处理:', e.message)
    }

    await db.collection('user-coupons').doc(userCouponId).update({
      status: nextStatus,
      order_id: '',
      use_time: null,
      remark: remark || '试课未成功，优惠券返还'
    })
    console.log('[restoreUserCoupon] 优惠券已恢复:', { userCouponId, status: nextStatus })
    return { restored: true, status: nextStatus }
  } catch (e) {
    console.error('[restoreUserCoupon] 恢复优惠券失败:', e)
    return { restored: false, message: e.message || '恢复优惠券失败' }
  }
}

module.exports = {
  restoreUserCoupon
}

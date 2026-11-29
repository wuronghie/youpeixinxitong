'use strict'
/**
 * 微信服务号通知
 * - testSendToMe：测发（scene: check_in | check_out | new_chat | appointment_success | appointment_done | review_remind | coupon_grant | coupon_claim）
 * - sendCheckIn / sendCheckOut / sendNewChat / sendAppointmentSuccess
 */

const uniID = require('uni-id-common')
const {
  getOaConfig,
  getUserOaOpenid,
  syncUserOaBind,
  sendCheckIn: sendCheckInMsg,
  sendCheckOut: sendCheckOutMsg,
  sendNewChat: sendNewChatMsg,
  sendAppointmentSuccess: sendAppointmentSuccessMsg,
  sendClassRemind: sendClassRemindMsg,
  sendReviewRemind: sendReviewRemindMsg,
  sendAppointmentDone: sendAppointmentDoneMsg,
  sendCouponGrant: sendCouponGrantMsg,
  sendCouponClaim: sendCouponClaimMsg,
  EIP_IPS
} = require('wx-oa-client')

function success(data = null, message = 'success') {
  return { code: 0, message, data }
}

function error(message = 'error', code = -1, data = null) {
  return { code, message, data }
}

function decodeSimpleToken(token) {
  if (!token || typeof token !== 'string') return null
  try {
    const decoded = Buffer.from(token, 'base64').toString('utf-8')
    const parts = decoded.split('_')
    return parts.length >= 1 && parts[0] ? parts[0] : null
  } catch (e) {
    return null
  }
}

async function resolveUid(ctx) {
  const token = ctx.getUniIdToken && ctx.getUniIdToken()
  if (!token) return null
  try {
    const payload = await ctx.uniID.checkToken(token)
    if (payload && !payload.code && payload.uid) return payload.uid
  } catch (e) {
    // fall through：兼容 user-login 的简单 base64 token
  }
  return decodeSimpleToken(token)
}

module.exports = {
  _before() {
    const clientInfo = this.getClientInfo()
    this.uniID = uniID.createInstance({ clientInfo })
  },

  async getSetupHint() {
    const conf = getOaConfig()
    const templates = conf.templates || {}
    return success({
      notifyType: conf.notifyType,
      hasAppId: !!conf.appid,
      hasSecret: !!conf.appsecret,
      mpAppId: conf.mpAppId || '',
      username: conf.username || '',
      oaName: conf.oaName || '服务号',
      templates: {
        check_in: !!templates.check_in,
        check_out: !!templates.check_out,
        new_chat: !!templates.new_chat,
        appointment_success: !!templates.appointment_success,
        appointment_done: !!templates.appointment_done,
        review_remind: !!templates.review_remind,
        coupon_grant: !!templates.coupon_grant,
        coupon_claim: !!templates.coupon_claim
      },
      eipWhitelist: EIP_IPS,
      tip: '旧模板消息：签到、签退、聊天、预约成功、上课到场、评价提醒'
    })
  },

  /**
   * 补绑当前用户服务号 openid（关注后调用；App 启动也会调）
   */
  async syncMyOaBind() {
    try {
      const uid = await resolveUid(this)
      if (!uid) return error('未登录')
      const res = await syncUserOaBind(uid)
      if (res.ok) {
        return success(
          { bound: true, reason: res.reason, oa_openid_tail: String(res.oa_openid || '').slice(-6) },
          '已绑定服务号'
        )
      }
      const tips = {
        no_unionid: '账号缺少 unionid，请退出后重新登录小程序，再确认已关注服务号',
        not_followed_or_pending: '未检测到服务号绑定。请用同一微信关注服务号后，重新打开小程序或重新登录',
        unsubscribed: '已取消关注服务号，通知将暂停。关注后即可重新绑定',
        no_user: '用户无效'
      }
      return success(
        { bound: false, reason: res.reason || '' },
        tips[res.reason] || '未绑定服务号'
      )
    } catch (e) {
      console.error('[wx-oa-notify] syncMyOaBind', e)
      return error(e.message || '补绑失败')
    }
  },

  /**
   * 测发。params.scene = check_in | check_out | new_chat | appointment_success | class_remind | review_remind
   */
  async testSendToMe(params = {}) {
    try {
      const uid = await resolveUid(this)
      if (!uid) return error('未登录或登录已过期，请重新登录后再试')
      const oaOpenid = await getUserOaOpenid(uid)
      if (!oaOpenid) {
        return error('当前账号未绑定服务号（请先关注服务号，确认 uni-id-users.wx_openid.h5 有值）')
      }

      const conf = getOaConfig()
      const scene = String(params.scene || 'check_in').trim()
      let result

      if (scene === 'new_chat') {
        if (!conf.templates.new_chat) return error('未配置 templates.new_chat')
        result = await sendNewChatMsg({
          user_id: uid,
          message_id: 'test_' + Date.now(),
          visitor_name: params.visitor_name || '测试访客',
          reason: params.reason || '测试聊天消息',
          pagepath: params.pagepath || 'pages/chat/list',
          client_msg_id: 'test_new_chat_' + uid + '_' + Date.now()
        })
      } else if (scene === 'appointment_success') {
        if (!conf.templates.appointment_success) return error('未配置 templates.appointment_success')
        result = await sendAppointmentSuccessMsg({
          user_id: uid,
          appointment_id: 'TEST' + Date.now(),
          order_no: params.order_no || ('APT' + Date.now()),
          date: params.date || '',
          type: params.type || '试课',
          project: params.project || '数学',
          pagepath: params.pagepath || 'pages/appointment/list',
          client_msg_id: 'test_appt_' + uid + '_' + Date.now()
        })
      } else if (scene === 'class_remind') {
        if (!conf.templates.class_remind) return error('未配置 templates.class_remind')
        result = await sendClassRemindMsg({
          user_id: uid,
          appointment_id: 'TEST' + Date.now(),
          visitor_name: params.visitor_name || '测试学员',
          service: params.service || '数学试课',
          time: params.time || '',
          phone: params.phone || '13800138000',
          pagepath: params.pagepath || 'pages/appointment/list',
          client_msg_id: 'test_class_' + uid + '_' + Date.now()
        })
      } else if (scene === 'appointment_done') {
        if (!conf.templates.appointment_done) return error('未配置 templates.appointment_done')
        result = await sendAppointmentDoneMsg({
          user_id: uid,
          appointment_id: 'TEST' + Date.now(),
          order_no: params.order_no || ('APT' + Date.now()),
          status: params.status || '已完成',
          tip: params.tip || '请及时评价课程',
          pagepath: params.pagepath || 'pages/appointment/list',
          client_msg_id: 'test_done_' + uid + '_' + Date.now()
        })
      } else if (scene === 'coupon_grant') {
        if (!conf.templates.coupon_grant) return error('未配置 templates.coupon_grant')
        result = await sendCouponGrantMsg({
          user_id: uid,
          name: params.name || '测试优惠券',
          coupon: { name: params.name || '测试优惠券', type: 'amount', amount: 10 },
          pagepath: params.pagepath || 'pages/coupon/list',
          client_msg_id: 'test_coupon_grant_' + uid + '_' + Date.now()
        })
      } else if (scene === 'coupon_claim') {
        if (!conf.templates.coupon_claim) return error('未配置 templates.coupon_claim')
        result = await sendCouponClaimMsg({
          user_id: uid,
          name: params.name || '测试优惠券',
          activity: params.activity || '邀请送券',
          coupon: { name: params.name || '测试优惠券', type: 'amount', amount: 10 },
          pagepath: params.pagepath || 'pages/coupon/list',
          client_msg_id: 'test_coupon_claim_' + uid + '_' + Date.now()
        })
      } else if (scene === 'check_out') {
        if (!conf.templates.check_out) return error('未配置 templates.check_out')
        result = await sendCheckOutMsg({
          user_id: uid,
          appointment_id: params.appointment_id || ('TEST' + Date.now()),
          course: params.course || '测试课程',
          place: params.place || '测试地点',
          person: params.person || '测试老师',
          time: params.time || '',
          pagepath: params.pagepath || 'pages/appointment/list',
          client_msg_id: 'test_check_out_' + uid + '_' + Date.now()
        })
      } else if (scene === 'review_remind') {
        if (!conf.templates.review_remind) return error('未配置 templates.review_remind')
        result = await sendReviewRemindMsg({
          user_id: uid,
          appointment_id: 'TEST' + Date.now(),
          visitor_name: params.visitor_name || '评价提醒',
          reason: params.reason || '3小时后将默认好评',
          pagepath: params.pagepath || 'pages/review/create',
          client_msg_id: 'test_review_' + uid + '_' + Date.now()
        })
      } else {
        if (!conf.templates.check_in) return error('未配置 templates.check_in')
        result = await sendCheckInMsg({
          user_id: uid,
          appointment_id: params.appointment_id || ('TEST' + Date.now()),
          course: params.course || '测试课程',
          place: params.place || '测试地点',
          person: params.person || '测试老师',
          time: params.time || '',
          pagepath: params.pagepath || 'pages/appointment/list',
          client_msg_id: 'test_check_in_' + uid + '_' + Date.now(),
          data: params.data
        })
      }

      if (result.skipped) {
        return error('未发送: ' + result.reason, -1, result)
      }
      if (!result.ok) {
        return error(result.errmsg || '发送失败', Number(result.errcode) || -1, result)
      }
      return success(result, '已发送，请查看服务号消息')
    } catch (e) {
      console.error('[wx-oa-notify] testSendToMe', e)
      return error(e.message || '发送失败')
    }
  },

  async sendCheckIn(params = {}) {
    try {
      const result = await sendCheckInMsg(params)
      return result.ok || result.skipped
        ? success(result, result.ok ? 'ok' : 'skipped')
        : error(result.errmsg || '发送失败', result.errcode || -1, result)
    } catch (e) {
      console.error('[wx-oa-notify] sendCheckIn', e)
      return error(e.message || '发送失败')
    }
  },

  async sendNewChat(params = {}) {
    try {
      const result = await sendNewChatMsg(params)
      return result.ok || result.skipped
        ? success(result, result.ok ? 'ok' : 'skipped')
        : error(result.errmsg || '发送失败', result.errcode || -1, result)
    } catch (e) {
      console.error('[wx-oa-notify] sendNewChat', e)
      return error(e.message || '发送失败')
    }
  },

  async sendAppointmentSuccess(params = {}) {
    try {
      const result = await sendAppointmentSuccessMsg(params)
      return result.ok || result.skipped
        ? success(result, result.ok ? 'ok' : 'skipped')
        : error(result.errmsg || '发送失败', result.errcode || -1, result)
    } catch (e) {
      console.error('[wx-oa-notify] sendAppointmentSuccess', e)
      return error(e.message || '发送失败')
    }
  },

  async sendClassRemind(params = {}) {
    try {
      const result = await sendClassRemindMsg(params)
      return result.ok || result.skipped
        ? success(result, result.ok ? 'ok' : 'skipped')
        : error(result.errmsg || '发送失败', result.errcode || -1, result)
    } catch (e) {
      console.error('[wx-oa-notify] sendClassRemind', e)
      return error(e.message || '发送失败')
    }
  },

  async sendReviewRemind(params = {}) {
    try {
      const result = await sendReviewRemindMsg(params)
      return result.ok || result.skipped
        ? success(result, result.ok ? 'ok' : 'skipped')
        : error(result.errmsg || '发送失败', result.errcode || -1, result)
    } catch (e) {
      console.error('[wx-oa-notify] sendReviewRemind', e)
      return error(e.message || '发送失败')
    }
  }
}

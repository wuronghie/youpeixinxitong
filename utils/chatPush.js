/**
 * uni-push 2.0：绑定 cid、按业务类型分发、页面订阅
 * 关联：chat-send.reportPushClientId；云侧 common/notify-push
 */

import { checkPendingTrialConfirmReminder } from '@/utils/trialConfirmReminder.js'
import { setBadge, hintBadge, refreshBadges } from '@/utils/badges.js'

export const CHAT_PUSH_EVENT = 'chat:push'
export const APP_PUSH_TYPES = {
	CHAT_NEW: 'chat_new',
	SYSTEM_MESSAGE: 'system_message',
	APPOINTMENT_UPDATE: 'appointment_update'
}

let bindInFlight = null
let lastBoundCid = ''
let listenerReady = false
const listeners = new Set()
const appPushListeners = new Set()

function log(...args) {
	console.log('[chatPush]', ...args)
}

function warn(...args) {
	console.warn('[chatPush]', ...args)
}

/**
 * 页面订阅聊天推送（会话页/列表页）
 */
export function onChatPush(handler) {
	if (typeof handler !== 'function') return
	listeners.add(handler)
	log('订阅 chat:push，当前监听数=', listeners.size)
}

export function offChatPush(handler) {
	if (!handler) return
	listeners.delete(handler)
	log('取消订阅 chat:push，当前监听数=', listeners.size)
}

/**
 * 订阅指定业务类型（system_message / appointment_update / chat_new）
 * @param {string|string[]} types
 * @param {Function} handler
 */
export function onAppPush(types, handler) {
	if (typeof handler !== 'function') return
	const typeSet = new Set(Array.isArray(types) ? types : [types])
	appPushListeners.add({ types: typeSet, fn: handler })
	log('订阅 app:push', [...typeSet], '当前监听数=', appPushListeners.size)
}

export function offAppPush(handler) {
	if (!handler) return
	for (const item of appPushListeners) {
		if (item.fn === handler) appPushListeners.delete(item)
	}
}

/**
 * 导航栏角标统一由 utils/badges.js 管理，这里不再保留独立的角标订阅，
 * 避免两套状态导致底边栏和「我的」页数字不一致。
 */

function emitAppPush(payload) {
	if (!payload || !payload.type) return
	log('分发 app:push type=', payload.type, '页面监听数=', appPushListeners.size)
	appPushListeners.forEach((item) => {
		if (!item.types.has(payload.type) && !item.types.has('*')) return
		try {
			item.fn(payload)
		} catch (e) {
			warn('app:push 监听执行失败:', e)
		}
	})
}

function emitChatPush(payload) {
	log('分发 chat:push → 页面监听数=', listeners.size, 'payload=', payload)
	listeners.forEach((fn) => {
		try {
			fn(payload)
		} catch (e) {
			warn('页面监听执行失败:', e)
		}
	})
	try {
		uni.$emit(CHAT_PUSH_EVENT, payload)
	} catch (e) {
		// ignore
	}
}

/**
 * 收到推送后刷新未读角标（不依赖 TabBar 是否挂载）
 */
async function refreshBadgeAfterPush(reason) {
	log('开始刷新角标，原因=', reason)
	try {
		// 统一走角标中心：聊天未读、系统通知、优惠券一次拉齐
		const snapshot = await refreshBadges({ force: true })
		return Number(snapshot && snapshot.chat) || 0
	} catch (e) {
		warn('刷新角标失败:', e)
	}
	return null
}

/**
 * 会话已读后主动刷新底部「消息」红点（打开会话 / markRead 后调用）
 */
export function refreshChatBadge(reason = 'markRead') {
	return refreshBadgeAfterPush(reason)
}

/**
 * 本地立即改角标（乐观更新，随后仍建议 refreshChatBadge 对齐服务端）
 */
export function setChatBadgeCount(count) {
	setBadge('chat', count)
}

/**
 * 登录后/启动时绑定 push_clientid
 */
export function bindPushClientId() {
	const token = uni.getStorageSync('uni_id_token') || uni.getStorageSync('token')
	if (!token) {
		warn('绑定 cid 跳过：未登录')
		return Promise.resolve(false)
	}
	if (bindInFlight) return bindInFlight

	log('开始 getPushClientId…')
	bindInFlight = new Promise((resolve) => {
		uni.getPushClientId({
			success: async (res) => {
				try {
					log('getPushClientId success=', res)
					const cid = res && res.cid
					if (!cid) {
						warn('无 cid：请确认 manifest.mp-weixin.unipush.enable、socket 合法域名、真机运行')
						resolve(false)
						return
					}
					if (cid === lastBoundCid) {
						log('cid 未变化，跳过上报', cid)
						resolve(true)
						return
					}
					const chatSend = uniCloud.importObject('chat-send', { customUI: true })
					const result = await chatSend.reportPushClientId({ push_clientid: cid })
					log('reportPushClientId 结果=', result)
					if (result && result.code === 0) {
						lastBoundCid = cid
						log('cid 绑定成功', cid)
						resolve(true)
						return
					}
					warn('reportPushClientId 异常:', result)
					resolve(false)
				} catch (e) {
					warn('reportPushClientId 失败:', e)
					resolve(false)
				} finally {
					bindInFlight = null
				}
			},
			fail: (err) => {
				warn('getPushClientId fail=', err)
				bindInFlight = null
				resolve(false)
			}
		})
	})

	return bindInFlight
}

export function clearBoundPushClientId() {
	lastBoundCid = ''
}

/**
 * 从 onPushMessage 回调中解析业务 payload
 */
export function parseAppPushPayload(res) {
	if (!res) return null

	const candidates = []
	if (res.data !== undefined) candidates.push(res.data)
	candidates.push(res)

	for (const item of candidates) {
		if (!item) continue
		let payload = item
		if (payload.payload !== undefined) payload = payload.payload
		if (typeof payload === 'string') {
			try {
				payload = JSON.parse(payload)
			} catch (e) {
				continue
			}
		}
		if (!payload || typeof payload !== 'object') continue

		const type = payload.type || ''
		const conversationId = payload.conversation_id || payload.conversationId || ''
		const appointmentId = payload.appointment_id || payload.appointmentId || ''
		const sendTime = Number(payload.send_time || payload.sendTime || Date.now())

		if (type === APP_PUSH_TYPES.SYSTEM_MESSAGE) {
			return {
				type: APP_PUSH_TYPES.SYSTEM_MESSAGE,
				message_type: payload.message_type || payload.messageType || 'system',
				related_id: payload.related_id || payload.relatedId || '',
				send_time: sendTime
			}
		}
		if (type === APP_PUSH_TYPES.APPOINTMENT_UPDATE) {
			return {
				type: APP_PUSH_TYPES.APPOINTMENT_UPDATE,
				appointment_id: appointmentId,
				status: payload.status || '',
				action: payload.action || '',
				send_time: sendTime
			}
		}
		if (type === APP_PUSH_TYPES.CHAT_NEW || conversationId) {
			return {
				type: APP_PUSH_TYPES.CHAT_NEW,
				conversation_id: conversationId,
				send_time: sendTime
			}
		}
	}
	return null
}

export function parseChatPushPayload(res) {
	const payload = parseAppPushPayload(res)
	if (!payload || payload.type !== APP_PUSH_TYPES.CHAT_NEW) return null
	return payload
}

/**
 * App 启动时注册一次
 */
export function setupChatPushListener() {
	if (listenerReady) {
		log('onPushMessage 已注册，跳过重复注册')
		return
	}
	listenerReady = true
	log('注册 uni.onPushMessage')
	uni.onPushMessage((res) => {
		log('★ 收到推送 onPushMessage 原始数据=', typeof res === 'object' ? JSON.stringify(res) : res)
		const payload = parseAppPushPayload(res)
		if (!payload) {
			log('无法识别的推送，忽略')
			return
		}
		log('解析后 payload=', payload)
		emitAppPush(payload)
		if (payload.type === APP_PUSH_TYPES.CHAT_NEW) {
			emitChatPush(payload)
			// 先本地 +1 让红点立刻出现，再与服务端对齐（对齐失败也保留提示）
			hintBadge('chat')
			refreshBadgeAfterPush('onPushMessage')
		}
		if (payload.type === APP_PUSH_TYPES.SYSTEM_MESSAGE) {
			// 系统消息 / 优惠券到账都会走这条推送：先让红点立刻出现，再对齐服务端
			hintBadge('system')
			refreshBadges({ force: true }).catch(() => {})
		}
		if (payload.type === APP_PUSH_TYPES.APPOINTMENT_UPDATE) {
			const needRemind = payload.action === 'clock_out' || payload.status === 'in_progress'
			if (needRemind) {
				checkPendingTrialConfirmReminder({ force: true })
			}
		}
	})
}

<template>
	<view class="conversation-page">
		<!-- 会话信息未就绪时先占位，避免闪现「支付信息费」 -->
		<view v-if="!isInitialized" class="conversation-loading">
			<text class="conversation-loading-text">加载中...</text>
		</view>

		<template v-else>
		<view v-if="conversationId && !useMock" class="peer-status">
			<view class="peer-dot" :class="{ 'peer-dot-on': peerOnline }"></view>
			<text class="peer-status-text">{{ peerOnline ? '对方在线' : '对方离线' }}</text>
		</view>
		<!-- 消息列表 -->
		<scroll-view
			scroll-y
			class="message-scroll"
			:scroll-into-view="scrollIntoView"
		>
			<view class="message-container">
				<view v-if="pagination.hasMore && !loadingMore" class="load-more-tip" @click="loadMoreHistory">
					查看更多消息
				</view>
				<view v-else-if="loadingMore" class="load-more-tip">加载中...</view>

				<view v-for="item in formattedMessages" :key="item.id" :id="item.id" class="message-wrapper">
					<view v-if="item.type === 'time'" class="time-divider">
						{{ item.label }}
					</view>
					<view v-else-if="isTrialInviteMessage(item.data)" class="message-item message-center">
						<!-- 试课邀请卡片 -->
						<view class="trial-invite-card">
							<view class="trial-invite-header">
								<text class="trial-invite-title">试课邀请</text>
							</view>
							<view class="trial-invite-content">
								<text class="trial-invite-desc">老师邀请您预约试课，点击填写信息并支付费用</text>
							</view>
							<view
								v-if="item.data.sender_role !== currentUserRole && getTrialInviteStatus(item.data) === 'trial_invited'"
								class="trial-invite-btn"
								@click="handleAcceptInvite(item.data)"
							>
								<text class="trial-invite-btn-text">填写信息并预约</text>
							</view>
							<view v-else class="trial-invite-status">
								<text class="trial-invite-status-text">{{ getTrialInviteStatusText(item.data) }}</text>
							</view>
						</view>
					</view>
					<view v-else-if="isAttendanceClockMessage(item.data)" class="message-item message-center">
						<view class="attendance-clock-card" @click="goAttendanceAppointment(item.data)">
							<view class="attendance-clock-header">
								<text class="attendance-clock-title">{{ getAttendanceClockTitle(item.data) }}</text>
							</view>
							<view class="attendance-clock-row">
								<text class="attendance-clock-label">时间</text>
								<text class="attendance-clock-value">{{ getAttendanceClockTime(item.data) }}</text>
							</view>
							<view v-if="getAttendanceClockAddress(item.data)" class="attendance-clock-row">
								<text class="attendance-clock-label">地点</text>
								<text class="attendance-clock-value">{{ getAttendanceClockAddress(item.data) }}</text>
							</view>
							<text class="attendance-clock-tip">{{ getAttendanceClockTip(item.data) }}</text>
						</view>
					</view>
					<view v-else-if="isReviewResultMessage(item.data)" class="message-item message-center">
						<view class="attendance-clock-card" @click="goReviewAppointment(item.data)">
							<view class="attendance-clock-header">
								<text class="attendance-clock-title">{{ getReviewResultTitle(item.data) }}</text>
							</view>
							<text class="review-stars">{{ getReviewStars(item.data) }}</text>
							<view v-if="getReviewResultLine(item.data)" class="attendance-clock-row">
								<text class="attendance-clock-label">结果</text>
								<text class="attendance-clock-value">{{ getReviewResultLine(item.data) }}</text>
							</view>
							<view v-if="getReviewTags(item.data)" class="attendance-clock-row">
								<text class="attendance-clock-label">标签</text>
								<text class="attendance-clock-value">{{ getReviewTags(item.data) }}</text>
							</view>
							<view v-if="getReviewContent(item.data)" class="attendance-clock-row">
								<text class="attendance-clock-label">评价</text>
								<text class="attendance-clock-value">{{ getReviewContent(item.data) }}</text>
							</view>
							<text class="attendance-clock-tip">{{ getReviewResultTip(item.data) }}</text>
						</view>
					</view>
					<view v-else class="message-item" :class="{ 'message-right': item.data.sender_role === currentUserRole }">
						<!-- 对方消息：头像在左，消息在右 -->
						<template v-if="item.data.sender_role !== currentUserRole">
							<image
								class="message-avatar"
								:src="displayImageUrl(otherUserInfo.avatar, defaultAvatarUrl)"
								mode="aspectFill"
							/>
							<view class="message-content-wrapper">
								<view class="message-bubble bubble-left">
									<text class="message-text">{{ item.data.content }}</text>
								</view>
							</view>
						</template>
						<!-- 自己消息：消息在左，头像在右 -->
						<template v-else>
							<view class="message-content-wrapper">
								<view class="message-bubble bubble-right">
									<text class="message-text">{{ item.data.content }}</text>
								</view>
							</view>
							<image
								class="message-avatar"
								:src="displayImageUrl(currentUserInfo.avatar, defaultAvatarUrl)"
								mode="aspectFill"
							/>
						</template>
					</view>
				</view>

				<view v-if="!formattedMessages.length && !loading" class="empty-message">
					<text class="empty-text">尚未开始对话，先和家长打个招呼吧</text>
				</view>
			</view>
		</scroll-view>

		<!-- 输入栏 -->
		<view class="input-bar">
			<view v-if="needPayDeposit" class="deposit-card">
				<text class="deposit-title">需先支付信息费</text>
				<text class="deposit-desc">{{ depositFeeHint }}</text>
				<view class="deposit-fee-row">
					<text class="deposit-fee-label">信息费</text>
					<text class="deposit-fee-value">¥{{ infoFeeAmount }}</text>
				</view>
				<view class="deposit-coupon-row" @click.stop="openCouponSelector">
					<text class="deposit-fee-label">优惠券</text>
					<view class="deposit-coupon-value">
						<text :class="canUseCoupon ? 'deposit-coupon-active' : 'deposit-coupon-muted'">{{ couponDisplayText }}</text>
						<text class="deposit-coupon-arrow">›</text>
					</view>
				</view>
				<view v-if="couponDiscountAmount > 0" class="deposit-fee-row">
					<text class="deposit-fee-label">已减优惠</text>
					<text class="deposit-discount-value">-¥{{ Number(couponDiscountAmount || 0).toFixed(2) }}</text>
				</view>
				<view v-if="couponDiscountAmount > 0" class="deposit-fee-row">
					<text class="deposit-fee-label">应付</text>
					<text class="deposit-payable-value">¥{{ Number(payableInfoFeeAmount || 0).toFixed(2) }}</text>
				</view>
				<view class="deposit-btn" @click.stop="handlePayDeposit" :class="{ 'deposit-btn-disabled': payingDeposit }">
					<text class="deposit-btn-text">{{ payDepositButtonText }}</text>
				</view>
			</view>
			<view v-else-if="waitingParentPay" class="wait-pay-tip">
				<text class="wait-pay-tip-text">家长已确认试课信息，等待支付试课费</text>
			</view>
			<view v-else class="input-wrapper">
				<view
					v-if="canShowInviteTrial"
					class="invite-mini"
					:class="{ disabled: invitingTrial }"
					@click="handleInviteTrial"
				>
					<text>{{ invitingTrial ? '发送中' : '邀请试课' }}</text>
				</view>
				<view class="input-box">
					<textarea
						v-model="inputText"
						class="input-textarea"
						auto-height
						:show-confirm-bar="false"
						:cursor-spacing="24"
						confirm-type="send"
						:maxlength="300"
						placeholder="发送消息（300字内）"
						@confirm="sendMessage"
						:disabled="sending || !canSend"
						placeholder-class="input-placeholder"
					/>
				</view>
				<view
					class="send-btn"
					:class="{ 'send-btn-active': canSendMessage }"
					@click="sendMessage"
				>
					<text class="send-btn-text">{{ sending ? '发送中' : '发送' }}</text>
				</view>
			</view>
		</view>
		</template>
		
		<!-- uni-pay 支付组件 -->
		<uni-pay
			ref="pay"
			height="70vh"
			:to-success-page="false"
			return-url="/pages-teacher/chat/conversation"
			logo="/static/logo.png"
			@success="onPaySuccess"
			@create="onPayCreate"
			@fail="onPayFail"
		></uni-pay>
		<!-- 试课费用确认弹窗 -->
		<view v-if="showTrialFeeModal" class="trial-fee-mask" @click="closeTrialFeeModal">
			<view class="trial-fee-panel" @click.stop>
				<text class="trial-fee-title">确认试课费用</text>
				<text class="trial-fee-desc">本次邀请的课时费仅作用于该次试课，不会修改您的档案定价。</text>
				<view class="trial-fee-row">
					<text class="trial-fee-label">课时费（元/小时）</text>
					<input
						class="trial-fee-input"
						type="digit"
						v-model="trialInviteHourlyRateInput"
						placeholder="请输入课时费"
					/>
				</view>
				<text class="trial-fee-total">试课总价（2小时）：¥{{ trialInviteTotalAmount }}</text>
				<view class="trial-fee-actions">
					<button class="trial-fee-btn trial-fee-btn-cancel" @click="closeTrialFeeModal">取消</button>
					<button class="trial-fee-btn trial-fee-btn-confirm" @click="confirmInviteTrial">确认发送</button>
				</view>
			</view>
		</view>
	</view>
</template>

<script>
import { getDefaultAvatarUrl, displayImageUrl } from '@/utils/imageConfig.js'

import { mockMessages, useMockData } from '@/utils/mockData.js'
import pullRefreshMixin from '@/utils/pullRefreshMixin.js'
import { saveAppointmentTeacherPreview } from '../utils/appointmentTeacherPreview.js'
import { createAndPayWithUniPay, payExistingOrderWithUniPay } from '../utils/payment.js'
import { CHAT_POLL_ENABLED, CHAT_POLL_INTERVAL } from '@/utils/chatPoll.js'
import { onChatPush, offChatPush, refreshChatBadge, onAppPush, offAppPush, APP_PUSH_TYPES } from '@/utils/chatPush.js'

export default {
	name: 'TeacherChatConversation',
	mixins: [pullRefreshMixin],
		data() {
			return {
				// 默认头像URL（从CDN）
				defaultAvatarUrl: getDefaultAvatarUrl(),
			conversationId: '',
			appointmentId: '',
			messages: [],
			inputText: '',
			useMock: false,
			loading: false,
			sending: false,
			loadingMore: false,
			scrollIntoView: '',
			currentUserRole: 'teacher',
			currentUserInfo: {},
			otherUserInfo: {},
			conversationInfo: {},
			inviteSource: '',
			trialInviteStatusMap: {},
			payingDeposit: false,
			couponPreview: null,
			couponLoading: false,
			ignorePayUntil: 0,
			invitingTrial: false, // 是否正在发送试课邀请
			hasTrialSuccess: false, // 与当前家长是否已有试课成功记录
			hasActiveTrial: false, // 是否有进行中的试课
			showTrialFeeModal: false,
			trialInviteHourlyRateInput: '',
			pendingInviteParentId: '',
			pagination: {
				page: 1,
				pageSize: 30,
				hasMore: true
			},
			isInitialized: false, // 标记是否已初始化完成
			pollTimer: null,
			presenceTimer: null,
			peerOnline: false,
			pollInterval: CHAT_POLL_INTERVAL.conversation,
			initPromise: null, // 保存初始化 Promise
			// 老师端自身课时费（元/小时），用于计算信息费 = 课时费 × 2
			teacherHourlyRate: 0,
			// 招募场景：按家长预算下限计算信息费
			recruitmentHourlyRate: 0
		}
	},
	computed: {
		// 信息费金额（元）= 课时费 × 2（一节试课 2 小时）；招募按家长下限，其余按老师定价
		infoFeeAmount() {
			const rate = Number(this.recruitmentHourlyRate) > 0
				? Number(this.recruitmentHourlyRate)
				: (Number(this.teacherHourlyRate) || 0)
			const fee = rate > 0 ? Number((rate * 2).toFixed(2)) : 0
			return fee > 0 ? fee : 1
		},
		depositFeeHint() {
			if (Number(this.recruitmentHourlyRate) > 0) {
				return `招募信息费 = 家长预算下限 ¥${Number(this.recruitmentHourlyRate)} × 2。可用优惠券抵扣。`
			}
			return '信息费 = 课时费 × 2。可用优惠券抵扣。'
		},
		trialInviteTotalAmount() {
			const rate = Number(this.trialInviteHourlyRateInput) || 0
			if (rate <= 0) return '0.00'
			return (rate * 2).toFixed(2)
		},
		infoFeeAmountCents() {
			return Math.round(this.payableInfoFeeAmount * 100)
		},
		canUseCoupon() {
			return this.infoFeeAmount > 0
		},
		payableInfoFeeAmount() {
			if (!this.couponPreview) return this.infoFeeAmount
			const payable = Number(this.couponPreview.payableAmount || 0)
			return payable >= 0 ? payable : this.infoFeeAmount
		},
		couponDiscountAmount() {
			if (!this.couponPreview) return 0
			return Number(this.couponPreview.discountAmount || 0)
		},
		couponDisplayText() {
			if (!this.canUseCoupon) return '暂无可用优惠券'
			if (this.couponPreview && this.couponPreview.couponName) {
				const discount = Number(this.couponDiscountAmount || 0)
				return discount > 0
					? `${this.couponPreview.couponName} 已减¥${discount.toFixed(2)}`
					: this.couponPreview.couponName
			}
			return '请选择优惠券'
		},
		payDepositButtonText() {
			if (this.payingDeposit) return '支付中...'
			const payable = Number(this.payableInfoFeeAmount || 0)
			if (this.couponPreview && payable <= 0) return '确认支付（优惠券全额抵扣）'
			return `支付信息费（¥${payable.toFixed(2)}）`
		},
		formattedMessages() {
			const result = []
			let lastLabel = ''
			this.messages.forEach((msg, index) => {
				const label = this.getDateLabel(msg.send_time)
				if (label !== lastLabel) {
					lastLabel = label
					result.push({ id: `time-${msg.message_id || index}`, type: 'time', label })
				}
				result.push({ id: `msg-${index}`, type: 'message', data: msg })
			})
			return result
		},
		needPayDeposit() {
			// 会话未加载完成前不展示，避免 chat_enabled 默认为空时闪现支付页
			if (!this.isInitialized) return false
			if (this.currentUserRole !== 'teacher') return false
			return this.conversationInfo.chat_enabled !== true
		},
		waitingParentPay() {
			if (!this.isInitialized) return false
			if (this.currentUserRole !== 'teacher') return false
			return Object.values(this.trialInviteStatusMap || {}).some(item => item && item.status === 'pending_payment')
		},
		canSend() {
			if (!this.isInitialized) return false
			if (!this.conversationInfo.chat_enabled) {
				return false
			}
			return true
		},
		canSendMessage() {
			if (this.sending) return false
			if (!this.conversationId) return false
			if (!this.inputText.trim()) return false
			if (!this.canSend) return false
			return true
		},
		canShowInviteTrial() {
			// 教师端可以显示邀请试课按钮（需要会话已存在且有家长ID）
			if (this.currentUserRole !== 'teacher') return false
			if (!this.conversationId) return false
			// 需要有家长ID（从会话信息中获取）
			const parentId = this.conversationInfo.parent_id || this.otherUserInfo?.user_id
			// 如果已经有试课成功记录，则不再显示邀请试课按钮
			if (this.hasTrialSuccess) return false
			// 有进行中的试课时不重复邀请；试课失败后可再次邀请
			if (this.hasActiveTrial) return false
			return !!parentId
		}
	},
	onLoad(options) {
		this.conversationId = options.conversationId || options.conversation_id || options.id || ''
		this.appointmentId = options.appointmentId || options.appointment_id || ''
		this.inviteSource = options.inviteSource || ''
		this.useMock = useMockData() === true

		const userInfo = uni.getStorageSync('userInfo')
		if (userInfo) {
			this.currentUserRole = userInfo.role || 'teacher'
			this.currentUserInfo = {
				nickname: userInfo.nickname || '我',
				avatar: userInfo.avatar || this.defaultAvatarUrl
			}
		}

		this.initConversation().then(() => this.loadRecruitmentHourlyRate())
		this.loadTeacherHourlyRate()
		this.syncNavTitle()
	},
	async onShow() {
		if (!this.isInitialized && !this.initPromise) {
			this.initConversation()
		}
		if (this.initPromise) {
			await this.initPromise
		}
		if (this.isInitialized && this.conversationId && !this.useMock) {
			console.log('[teacher-chat] onShow 就绪，绑定 push，conversationId=', this.conversationId)
			this.loadNewMessages()
			this.loadTrialInviteStatuses()
			this.startPolling()
			this.startPresence()
			this.bindChatPush()
		} else {
			console.warn('[teacher-chat] onShow 未绑定 push', {
				isInitialized: this.isInitialized,
				conversationId: this.conversationId,
				useMock: this.useMock
			})
		}
	},
	onHide() {
		this.stopPolling()
		this.stopPresence()
		this.unbindChatPush()
	},
	onUnload() {
		this.stopPolling()
		this.stopPresence()
		this.unbindChatPush()
	},
	methods: {
		displayImageUrl,
		bindChatPush() {
			if (this._onChatPush) return
			this._onChatPush = (payload) => {
				console.log('[teacher-chat] 收到 push，准备拉增量', payload, '当前会话=', this.conversationId)
				if (!this.conversationId) return
				if (payload && payload.conversation_id && payload.conversation_id !== this.conversationId) {
					console.log('[teacher-chat] 非本会话 push，忽略')
					return
				}
				this.loadNewMessages()
				this.loadTrialInviteStatuses()
			}
			onChatPush(this._onChatPush)
			this._onAppointmentPush = () => {
				this.loadTrialInviteStatuses()
			}
			onAppPush(APP_PUSH_TYPES.APPOINTMENT_UPDATE, this._onAppointmentPush)
		},
		unbindChatPush() {
			if (!this._onChatPush) return
			offChatPush(this._onChatPush)
			this._onChatPush = null
			if (this._onAppointmentPush) {
				offAppPush(this._onAppointmentPush)
				this._onAppointmentPush = null
			}
		},
		startPresence() {
			this.stopPresence(false)
			if (this.useMock || !this.conversationId) return
			this.reportPresence(true)
			this.presenceTimer = setInterval(() => {
				this.reportPresence(true)
			}, 20000)
		},
		stopPresence(clearRemote = true) {
			if (this.presenceTimer) {
				clearInterval(this.presenceTimer)
				this.presenceTimer = null
			}
			if (clearRemote) this.reportPresence(false)
		},
		async reportPresence(active) {
			if (!this.conversationId || this.useMock) return
			try {
				const chatSend = uniCloud.importObject('chat-send', { customUI: true })
				const res = await chatSend.touchViewing({
					conversation_id: this.conversationId,
					active
				})
				if (active && res && res.code === 0 && res.data) {
					this.peerOnline = !!res.data.peer_online
				}
			} catch (e) {}
		},
		startPolling() {
			this.stopPolling()
			if (!CHAT_POLL_ENABLED) return
			if (!this.useMock && this.conversationId) {
				this.pollTimer = setInterval(() => {
					if (this.loading || this.sending) return
					this.loadNewMessages()
					// 试课邀请状态可能已变但无新消息（或 push 未到），定时刷新卡片
					this.loadTrialInviteStatuses()
				}, this.pollInterval)
			}
		},
		stopPolling() {
			if (this.pollTimer) {
				clearInterval(this.pollTimer)
				this.pollTimer = null
			}
		},
		async refreshData() {
			console.log('[teacher-chat-conversation] 下拉刷新：重新加载消息')
			await this.refreshMessages()
		},
		// 读取当前教师的 hourly_rate，供信息费金额展示和支付用
		async loadTeacherHourlyRate() {
			try {
				const teacherProfile = uniCloud.importObject('teacher-profile', { customUI: true })
				const res = await teacherProfile.getProfile()
				if (res && res.code === 0 && res.data) {
					this.teacherHourlyRate = Number(res.data.hourly_rate) || 0
				}
			} catch (e) {
				console.warn('[信息费] 获取教师课时费失败，使用兜底金额:', e)
			}
		},
		async loadRecruitmentHourlyRate() {
			const aptId = this.appointmentId || (this.conversationInfo && this.conversationInfo.appointment_id)
			if (!aptId || this.useMock) return
			try {
				const query = uniCloud.importObject('appointment-query', { customUI: true })
				const res = await query.getAppointmentDetail({ appointment_id: aptId })
				const apt = res && res.data
				if (!apt) return
				const isRecruitment = !!(apt.recruitment_id || apt.invited_via === 'recruitment' || this.inviteSource === 'recruitment')
				if (!isRecruitment) return
				const rate = Number(apt.trial_invite_hourly_rate || apt.hourly_rate || 0)
				if (rate > 0) this.recruitmentHourlyRate = rate
			} catch (e) {
				console.warn('[信息费] 获取招募课时费失败:', e)
			}
		},
		async initConversation() {
			if (this.initPromise) return this.initPromise
			this.initPromise = (async () => {
				try {
					if (this.appointmentId && !this.conversationId && !this.useMock) {
						try {
							const chatSend = uniCloud.importObject('chat-send', { customUI: true })
							const res = await chatSend.getConversation({ appointment_id: this.appointmentId })
							if (res.code === 0) {
								this.conversationId = res.data.conversation_id
								this.conversationInfo = res.data
								await this.loadUserInfo()
								await this.checkTrialStatus()
								await this.refreshMessages()
							} else {
								uni.showToast({ title: res.message || '获取会话失败', icon: 'none' })
							}
						} catch (error) {
							console.error('获取会话失败:', error)
							uni.showToast({ title: '获取会话失败', icon: 'none' })
						}
					} else {
						await this.loadUserInfo()
						await this.checkTrialStatus()
						await this.refreshMessages()
					}
				} finally {
					this.isInitialized = true
				}
			})()
			try {
				await this.initPromise
			} finally {
				this.initPromise = null
			}
			return true
		},
		async loadUserInfo() {
			try {
				if (this.useMock) {
					this.otherUserInfo = { nickname: '家长', avatar: '/static/default-avatar.png' }
					this.syncNavTitle()
					return
				}
				const chatSend = uniCloud.importObject('chat-send', { customUI: true })
				const params = {}
				if (this.conversationId) params.conversation_id = this.conversationId
				if (this.appointmentId) params.appointment_id = this.appointmentId
				if (!params.conversation_id && !params.appointment_id) return
				const res = await chatSend.getConversationWithUserInfo(params)
				if (res.code === 0) {
					this.conversationInfo = res.data
					if (res.data.current_user) {
						this.currentUserInfo = {
							nickname: res.data.current_user.nickname || '我',
							avatar: res.data.current_user.avatar || '/static/default-avatar.png'
						}
						if (res.data.current_user.role) {
							this.currentUserRole = res.data.current_user.role
						}
					}
					if (res.data.other_user) {
						this.otherUserInfo = {
							nickname: res.data.other_user.nickname || res.data.other_user.display_name || '家长',
							avatar: res.data.other_user.avatar || '/static/default-avatar.png'
						}
						this.syncNavTitle()
					}
					if (!this.conversationId && res.data.conversation_id) {
						this.conversationId = res.data.conversation_id
					}
				}
			} catch (error) {
				console.error('加载用户信息失败:', error)
			}
		},
		// 检查与当前会话家长是否已有试课成功记录，用于控制“邀请试课”按钮显示
		async checkTrialStatus() {
			try {
				if (this.useMock) {
					this.hasTrialSuccess = false
					return
				}
				if (this.currentUserRole !== 'teacher') {
					this.hasTrialSuccess = false
					return
				}
				const parentId = this.conversationInfo.parent_id
				if (!parentId) {
					this.hasTrialSuccess = false
					return
				}
				const appointmentQuery = uniCloud.importObject('appointment-query', { customUI: true })
				const res = await appointmentQuery.checkTrialStatusForParent({ parent_id: parentId })
				if (res.code === 0 && res.data) {
					this.hasTrialSuccess = !!res.data.hasTrialSuccess
					this.hasActiveTrial = !!res.data.hasActiveTrial
					console.log('[teacher-chat-conversation] 试课状态检查结果:', res.data)
				} else {
					this.hasTrialSuccess = false
					this.hasActiveTrial = false
				}
			} catch (error) {
				console.error('[teacher-chat-conversation] 检查试课状态失败:', error)
				this.hasTrialSuccess = false
				this.hasActiveTrial = false
			}
		},
		async refreshMessages() {
			this.pagination.page = 1
			this.pagination.hasMore = true
			this.messages = []
			await this.fetchMessages({ page: 1, reset: true })
		},
		async loadNewMessages() {
			// 增量拉取新消息（pollUpdates）
			if (!this.conversationId || this.useMock) {
				return
			}
			if (this.loading || this.sending) {
				return
			}

			try {
				const chatSend = uniCloud.importObject('chat-send', { customUI: true })
				const sinceTime = this.messages.length
					? Number(this.messages[this.messages.length - 1].send_time || 0)
					: 0
				const res = await chatSend.pollUpdates({
					mode: 'conversation',
					conversation_id: this.conversationId,
					since_time: sinceTime
				})

				if (res.code !== 0 || !res.data) return

				const fetchedMessages = (res.data.messages || []).map(msg => ({
					message_id: msg.message_id,
					conversation_id: msg.conversation_id,
					sender_id: msg.sender_id,
					sender_role: msg.sender_role,
					content: msg.content,
					send_time: msg.send_time,
					is_read: msg.is_read
				}))

				if (!fetchedMessages.length) return

				const messageMap = new Map()
				this.messages.forEach(msg => messageMap.set(msg.message_id, msg))
				let hasBrandNew = false
				fetchedMessages.forEach(msg => {
					if (!messageMap.has(msg.message_id)) hasBrandNew = true
					messageMap.set(msg.message_id, msg)
				})
				if (!hasBrandNew && this.messages.length > 0) return

				this.messages = Array.from(messageMap.values()).sort((a, b) => a.send_time - b.send_time)
				this.$nextTick(() => {
					if (this.messages.length > 0) {
						this.scrollIntoView = `msg-${this.messages.length - 1}`
					}
				})

				const hasIncoming = fetchedMessages.some(msg => msg.sender_role !== 'teacher')
				if (hasIncoming || sinceTime === 0) {
					await chatSend.markRead({ conversation_id: this.conversationId })
					refreshChatBadge('teacher-conversation-poll')
				}
				this.loadTrialInviteStatuses()
			} catch (error) {
				console.error('加载新消息失败:', error)
				if (this.messages.length === 0) {
					await this.refreshMessages()
				}
			}
		},
		async loadMoreHistory() {
			if (!this.pagination.hasMore || this.loadingMore || this.useMock) {
				return
			}
			this.loadingMore = true
			await this.fetchMessages({ page: this.pagination.page + 1, prepend: true })
			this.loadingMore = false
		},
		async fetchMessages({ page = 1, reset = false, prepend = false } = {}) {
			if (!this.conversationId) return
			try {
				if (this.useMock) {
					const mockData = mockMessages
						.filter(msg => msg.conversation_id === this.conversationId)
						.sort((a, b) => a.send_time - b.send_time)
					this.messages = mockData
					return
				}

				if (this.loading) return
				this.loading = true

				const chatSend = uniCloud.importObject('chat-send', { customUI: true })
				const res = await chatSend.getMessages({
					conversation_id: this.conversationId,
					page,
					pageSize: this.pagination.pageSize
				})

				if (res.code === 0 && res.data) {
					const fetched = (res.data.messages || []).map(msg => ({
						message_id: msg.message_id,
						conversation_id: msg.conversation_id,
						sender_id: msg.sender_id,
						sender_role: msg.sender_role,
						content: msg.content,
						send_time: msg.send_time,
						is_read: msg.is_read
					}))

					if (prepend) {
						this.messages = [...fetched, ...this.messages]
						this.pagination.page = page
						this.$nextTick(() => {
							if (fetched.length > 0) {
								this.scrollIntoView = `msg-${fetched.length}`
							}
						})
					} else {
						this.messages = fetched
						this.pagination.page = page
						this.$nextTick(() => {
							if (this.messages.length > 0) {
								this.scrollIntoView = `msg-${this.messages.length - 1}`
							}
						})
					}

					this.pagination.hasMore = !!res.data.hasMore

					if (!prepend) {
						await chatSend.markRead({ conversation_id: this.conversationId })
						refreshChatBadge('teacher-conversation-open')
						this.loadTrialInviteStatuses()
					}
				} else {
					uni.showToast({ title: res.message || '消息加载失败', icon: 'none' })
				}
			} catch (error) {
				console.error('加载消息失败:', error)
				uni.showToast({ title: '加载失败，请稍后再试', icon: 'none' })
			} finally {
				this.loading = false
			}
		},
		async sendMessage() {
			if (!this.inputText.trim() || this.sending || !this.conversationId) return
			const content = this.inputText.trim()
			this.inputText = ''

			const tempMsg = {
				message_id: `temp_${Date.now()}`,
				conversation_id: this.conversationId,
				sender_role: this.currentUserRole,
				content,
				send_time: Date.now(),
				is_read: false
			}
			this.messages = [...this.messages, tempMsg]
			this.$nextTick(() => {
				this.scrollIntoView = `msg-${this.messages.length - 1}`
			})

			if (this.useMock) {
				return
			}

			try {
				this.sending = true
				const chatSend = uniCloud.importObject('chat-send', { customUI: true })
				const res = await chatSend.send({
					conversation_id: this.conversationId,
					message_type: 'text',
					content
				})
				console.log('[teacher-chat] send 返回=', res)
				console.log('[teacher-chat] push 调试=', res.data && res.data.push)
				console.log('[teacher-chat] oa 调试=', res.data && res.data.oa)
				if (res.code === 0) {
					const pushInfo = (res.data && res.data.push) || {}
					const oaInfo = (res.data && res.data.oa) || {}
					if (pushInfo.error || !(pushInfo.cids && pushInfo.cids.length)) {
						console.warn('[teacher-chat] 推送可能未成功送达对方:', pushInfo)
					} else {
						console.log('[teacher-chat] 已触发推送 → receiver=', res.data.receiver_id, 'cids=', pushInfo.cids)
					}
					if (oaInfo.skipped || oaInfo.ok === false) {
						console.warn('[teacher-chat] 服务号通知未送达家长:', oaInfo)
					} else if (oaInfo.ok) {
						console.log('[teacher-chat] 服务号通知已发送')
					}
					const index = this.messages.findIndex(msg => msg.message_id === tempMsg.message_id)
					if (index !== -1) {
						this.messages.splice(index, 1, {
							...tempMsg,
							message_id: res.data.message_id,
							send_time: res.data.send_time
						})
					}
				} else {
					this.rollbackTempMessage(tempMsg.message_id, res.message)
				}
			} catch (error) {
				console.error('发送消息失败:', error)
				this.rollbackTempMessage(tempMsg.message_id)
			} finally {
				this.sending = false
			}
		},
		rollbackTempMessage(tempId, message = '发送失败，请稍后再试') {
			const index = this.messages.findIndex(msg => msg.message_id === tempId)
			if (index !== -1) {
				this.messages.splice(index, 1)
			}
			uni.showToast({ title: message, icon: 'none' })
		},
		getDateLabel(timestamp) {
			const date = new Date(timestamp)
			const today = new Date()
			const diff = today.setHours(0, 0, 0, 0) - date.setHours(0, 0, 0, 0)
			if (diff === 0) {
				return `今天 ${this.formatTime(timestamp)}`
			}
			if (diff === 86400000) {
				return `昨天 ${this.formatTime(timestamp)}`
			}
			const month = String(date.getMonth() + 1).padStart(2, '0')
			const day = String(date.getDate()).padStart(2, '0')
			const hour = String(date.getHours()).padStart(2, '0')
			const minute = String(date.getMinutes()).padStart(2, '0')
			return `${month}-${day} ${hour}:${minute}`
		},
		formatTime(timestamp) {
			const date = new Date(timestamp)
			const hour = String(date.getHours()).padStart(2, '0')
			const minute = String(date.getMinutes()).padStart(2, '0')
			return `${hour}:${minute}`
		},
		formatStatus(status) {
			const map = {
				pending_confirm: '待确认',
				pending_payment: '待支付',
				confirmed: '进行中',
				completed: '已完成'
			}
			return map[status] || '沟通中'
		},
		goBack() {
			uni.navigateBack()
		},
		syncNavTitle() {
			uni.setNavigationBarTitle({
				title: (this.otherUserInfo && this.otherUserInfo.nickname) || '家长'
			})
		},
		/**
		 * 判断消息是否为试课邀请消息
		 * @param {Object} msg - 消息对象
		 * @returns {Boolean}
		 */
		isTrialInviteMessage(msg) {
			if (!msg || !msg.content) return false
			try {
				// 尝试解析 content 为 JSON，判断是否为邀请消息
				const parsed = JSON.parse(msg.content)
				return parsed && parsed.type === 'trial_invite' && parsed.invite_id
			} catch (e) {
				return false
			}
		},
		parseAttendanceClockPayload(msg) {
			if (!msg || !msg.content) return null
			try {
				const parsed = typeof msg.content === 'string' ? JSON.parse(msg.content) : msg.content
				if (parsed && parsed.type === 'attendance_clock') return parsed
			} catch (e) {
				return null
			}
			return null
		},
		isAttendanceClockMessage(msg) {
			return !!this.parseAttendanceClockPayload(msg)
		},
		getAttendanceClockIcon(msg) {
			const p = this.parseAttendanceClockPayload(msg)
			return p && p.action === 'clock_out' ? '🏁' : '📍'
		},
		getAttendanceClockTitle(msg) {
			const p = this.parseAttendanceClockPayload(msg)
			return (p && p.title) || '打卡提醒'
		},
		getAttendanceClockTime(msg) {
			const p = this.parseAttendanceClockPayload(msg)
			const ts = Number(p && p.clock_time)
			if (!ts) return '-'
			const d = new Date(ts)
			const pad = (n) => String(n).padStart(2, '0')
			return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
		},
		getAttendanceClockAddress(msg) {
			const p = this.parseAttendanceClockPayload(msg)
			return (p && p.address) || ''
		},
		getAttendanceClockTip(msg) {
			const p = this.parseAttendanceClockPayload(msg)
			return (p && p.tip) || '点击查看预约详情'
		},
		goAttendanceAppointment(msg) {
			const p = this.parseAttendanceClockPayload(msg)
			const id = (p && p.appointment_id) || this.appointmentId
			if (!id) {
				uni.showToast({ title: '未关联预约', icon: 'none' })
				return
			}
			uni.navigateTo({ url: `/pages-teacher/appointment/detail?id=${id}` })
		},
		parseReviewResultPayload(msg) {
			if (!msg || !msg.content) return null
			try {
				const parsed = typeof msg.content === 'string' ? JSON.parse(msg.content) : msg.content
				if (parsed && parsed.type === 'review_result') return parsed
			} catch (e) {
				return null
			}
			return null
		},
		isReviewResultMessage(msg) {
			return !!this.parseReviewResultPayload(msg)
		},
		getReviewResultTitle(msg) {
			const p = this.parseReviewResultPayload(msg)
			return (p && p.title) || '课程评价'
		},
		getReviewStars(msg) {
			const p = this.parseReviewResultPayload(msg)
			const n = Math.min(5, Math.max(0, Number(p && p.rating) || 0))
			return '★'.repeat(n) + '☆'.repeat(5 - n)
		},
		getReviewResultLine(msg) {
			const p = this.parseReviewResultPayload(msg)
			if (!p) return ''
			if (p.is_auto) return '系统默认好评'
			if (p.is_satisfied === true) return '试课成功'
			if (p.is_satisfied === false) return '试课不满意'
			return ''
		},
		getReviewTags(msg) {
			const p = this.parseReviewResultPayload(msg)
			const tags = (p && Array.isArray(p.tags)) ? p.tags.filter(Boolean) : []
			return tags.join('、')
		},
		getReviewContent(msg) {
			const p = this.parseReviewResultPayload(msg)
			return (p && p.content) || ''
		},
		getReviewResultTip(msg) {
			const p = this.parseReviewResultPayload(msg)
			return (p && p.tip) || '点击查看预约详情'
		},
		goReviewAppointment(msg) {
			const p = this.parseReviewResultPayload(msg)
			const id = (p && p.appointment_id) || this.appointmentId
			if (!id) {
				uni.showToast({ title: '未关联预约', icon: 'none' })
				return
			}
			uni.navigateTo({ url: `/pages-teacher/appointment/detail?id=${id}` })
		},
		/**
		 * 从邀请消息中提取邀请ID
		 * @param {Object} msg - 消息对象
		 * @returns {String}
		 */
		getInviteIdFromMessage(msg) {
			if (!this.isTrialInviteMessage(msg)) return ''
			try {
				const parsed = JSON.parse(msg.content)
				return parsed.invite_id || ''
			} catch (e) {
				return ''
			}
		},
		getTrialInviteStatus(msg) {
			const inviteId = this.getInviteIdFromMessage(msg)
			return this.trialInviteStatusMap[inviteId]?.status || ''
		},
		getTrialInviteStatusText(msg) {
			const status = this.getTrialInviteStatus(msg)
			const inviteId = this.getInviteIdFromMessage(msg)
			const info = this.trialInviteStatusMap[inviteId] || {}
			if (status === 'trial_invited') {
				return msg.sender_role === this.currentUserRole ? '已发送邀请' : '待处理邀请'
			}
			if (status === 'rejected') return '家长未通过，可重新邀请'
			if (status === 'pending_payment') return '家长已确认，待支付试课费'
			if (status === 'pending_confirm') return '家长已支付，等待确认'
			if (['confirmed', 'in_progress'].includes(status)) {
				return info.parent_paid ? '家长已支付试课费，请按约定时间上课' : '家长已通过'
			}
			if (status === 'completed') return '试课已完成'
			if (status) return '邀请已处理'
			return '加载中...'
		},
		async loadTrialInviteStatuses() {
			const inviteIds = Array.from(new Set((this.messages || [])
				.map(msg => this.getInviteIdFromMessage(msg))
				.filter(Boolean)))
			if (!inviteIds.length || this.useMock) return
			try {
				const appointmentQuery = uniCloud.importObject('appointment-query', { customUI: true })
				const entries = await Promise.all(inviteIds.map(async inviteId => {
					try {
						const res = await appointmentQuery.getAppointmentDetail({ appointment_id: inviteId })
						if (res.code === 0 && res.data) {
							return [inviteId, {
								status: res.data.status,
								parent_paid: !!res.data.parent_paid,
								total_amount: Number(res.data.total_amount || 0)
							}]
						}
					} catch (e) {
						console.warn('[teacher-chat-conversation] 加载试课邀请状态失败:', inviteId, e)
					}
					return [inviteId, this.trialInviteStatusMap[inviteId] || { status: '' }]
				}))
				const nextMap = { ...this.trialInviteStatusMap }
				entries.forEach(([inviteId, item]) => {
					nextMap[inviteId] = item
				})
				this.trialInviteStatusMap = nextMap
				if (entries.some(([, item]) => item.status === 'rejected')) {
					this.checkTrialStatus()
				}
			} catch (e) {
				console.warn('[teacher-chat-conversation] 批量加载试课邀请状态失败:', e)
			}
		},
		/**
		 * 处理邀请试课
		 * 功能：调用云函数创建试课邀请，并发送邀请卡片消息
		 */
		async handleInviteTrial() {
			if (this.invitingTrial || !this.conversationId) return

			const parentId = this.conversationInfo.parent_id || this.otherUserInfo?.user_id
			if (!parentId && (this.inviteSource !== 'recruitment' || !this.appointmentId)) {
				uni.showToast({ title: '未找到家长信息', icon: 'none' })
				return
			}

			// 招募入口已有预约时直接发卡片；否则先确认试课费用
			if (this.appointmentId && this.inviteSource === 'recruitment') {
				await this.sendTrialInviteCard(this.appointmentId)
				return
			}

			// 暂时取消不低于120的限制；默认仍带出档案课时费（有则用）
			const defaultRate = Number(this.teacherHourlyRate) || ''
			this.trialInviteHourlyRateInput = defaultRate ? String(defaultRate) : ''
			this.pendingInviteParentId = parentId
			this.showTrialFeeModal = true
		},
		closeTrialFeeModal() {
			this.showTrialFeeModal = false
			this.pendingInviteParentId = ''
		},
		async confirmInviteTrial() {
			const rate = Number(this.trialInviteHourlyRateInput)
			if (!rate || rate <= 0) {
				uni.showToast({ title: '请填写有效的试课课时费', icon: 'none' })
				return
			}
			const parentId = this.pendingInviteParentId
			if (!parentId) {
				uni.showToast({ title: '未找到家长信息', icon: 'none' })
				return
			}
			this.showTrialFeeModal = false
			this.invitingTrial = true
			try {
				const appointmentCreate = uniCloud.importObject('appointment-create', { customUI: true })
				const inviteRes = await appointmentCreate.inviteTrial({
					parent_id: parentId,
					trial_hourly_rate: rate
				})
				if (inviteRes.code !== 0) {
					uni.showToast({ title: inviteRes.message || '发送邀请失败', icon: 'none' })
					return
				}
				const inviteId = inviteRes.data?.appointment_id
				if (!inviteId) {
					uni.showToast({ title: '邀请创建失败', icon: 'none' })
					return
				}
				await this.sendTrialInviteCard(inviteId)
				this.hasActiveTrial = true
			} catch (error) {
				console.error('发送试课邀请失败:', error)
				uni.showToast({ title: '发送失败，请稍后再试', icon: 'none' })
			} finally {
				this.invitingTrial = false
				this.pendingInviteParentId = ''
			}
		},
		async sendTrialInviteCard(inviteId) {
			const inviteMessageContent = JSON.stringify({
				type: 'trial_invite',
				invite_id: inviteId
			})
			const chatSend = uniCloud.importObject('chat-send', { customUI: true })
			const sendRes = await chatSend.send({
				conversation_id: this.conversationId,
				message_type: 'text',
				content: inviteMessageContent
			})
			if (sendRes.code === 0) {
				this.appointmentId = inviteId
				this.trialInviteStatusMap = {
					...this.trialInviteStatusMap,
					[inviteId]: { status: 'trial_invited' }
				}
				uni.showToast({ title: '邀请已发送', icon: 'success' })
				setTimeout(() => {
					this.loadNewMessages()
					this.checkTrialStatus()
				}, 500)
			} else {
				uni.showToast({ title: sendRes.message || '发送失败', icon: 'none' })
			}
		},
		/**
		 * 处理接受邀请（家长端使用）
		 * @param {Object} msg - 邀请消息对象
		 */
		handleAcceptInvite(msg) {
			const inviteId = this.getInviteIdFromMessage(msg)
			if (!inviteId) {
				uni.showToast({ title: '邀请信息无效', icon: 'none' })
				return
			}
			saveAppointmentTeacherPreview({
				teacherUid: this.conversationInfo?.teacher_id || '',
				teacher_id: this.conversationInfo?.teacher_id || '',
				display_name: this.otherUserInfo.nickname || '',
				name: this.otherUserInfo.nickname || '',
				nickname: this.otherUserInfo.nickname || '',
				avatar: this.otherUserInfo.avatar || ''
			})
			uni.navigateTo({
				url: `/pages-biz/appointment/create?invite_id=${inviteId}`
			})
		},
		async openCouponSelector() {
			if (this.couponLoading) return
			if (!this.canUseCoupon) {
				uni.showToast({ title: '信息费金额异常，无法使用优惠券', icon: 'none' })
				return
			}

			this.couponLoading = true
			try {
				const couponCenter = uniCloud.importObject('coupon-center', { customUI: true })
				const res = await couponCenter.getAvailableCoupons({ role: 'teacher' })
				if (res.code !== 0) {
					uni.showToast({ title: res.message || '加载优惠券失败', icon: 'none' })
					return
				}

				const list = (res.data && res.data.list) || []
				if (!list.length) {
					uni.showToast({ title: '暂无可用优惠券', icon: 'none' })
					return
				}

				const usableCoupons = list.filter(c => {
					const minSpend = Number(c.min_spend || 0)
					return minSpend <= 0 || this.infoFeeAmount >= minSpend
				})
				if (!usableCoupons.length) {
					uni.showToast({ title: '当前信息费未达到优惠券使用门槛', icon: 'none' })
					return
				}

				const itemList = ['不使用优惠券', ...usableCoupons.map(c => {
					const title = c.type === 'amount'
						? `减¥${Number(c.amount || 0).toFixed(2)}`
						: `${(Number(c.discount || 0) * 10).toFixed(1)}折`
					const minText = Number(c.min_spend || 0) > 0 ? ` 满¥${Number(c.min_spend).toFixed(2)}可用` : ' 无门槛'
					return `${c.name || '优惠券'} ${title}${minText}`
				})]

				uni.showActionSheet({
					itemList,
					success: ({ tapIndex }) => {
						this.ignorePayUntil = Date.now() + 800
						if (tapIndex === 0) {
							this.couponPreview = null
							return
						}

						const couponRecord = usableCoupons[tapIndex - 1]
						if (!couponRecord) return

						setTimeout(async () => {
							try {
								const previewRes = await couponCenter.previewForInfoFee({
									amount: this.infoFeeAmount,
									user_coupon_id: couponRecord._id
								})
								if (previewRes.code === 0 && previewRes.data) {
									this.couponPreview = {
										...previewRes.data,
										couponName: couponRecord.name || previewRes.data.couponName
									}
									uni.showToast({ title: '已选择优惠券，请点击支付完成抵扣', icon: 'none' })
								} else {
									uni.showToast({ title: previewRes.message || '优惠券不可用', icon: 'none' })
								}
							} catch (e) {
								console.error('试算教师优惠券失败:', e)
								uni.showToast({ title: '优惠券试算失败，请稍后重试', icon: 'none' })
							}
						}, 50)
					}
				})
			} catch (error) {
				console.error('打开教师优惠券选择失败:', error)
				uni.showToast({ title: '加载优惠券失败', icon: 'none' })
			} finally {
				this.couponLoading = false
			}
		},
		async handlePayDeposit() {
			if (this.payingDeposit) return
			if (Date.now() < this.ignorePayUntil) return

			const appointmentId = this.appointmentId || this.conversationInfo?.appointment_id
			if (!appointmentId) {
				uni.showToast({ title: '未找到预约信息', icon: 'none' })
				return
			}

			const userInfo = uni.getStorageSync('userInfo') || {}
			if (!userInfo.uid) {
				uni.showToast({ title: '请先登录', icon: 'none' })
				return
			}

			const hasCouponPreview = !!this.couponPreview
			const discount = Number(this.couponDiscountAmount || 0)
			const payableAmount = Number(this.payableInfoFeeAmount || 0)
			const confirmContent = hasCouponPreview
				? `信息费：¥${Number(this.infoFeeAmount || 0).toFixed(2)}\n优惠券减免：-¥${discount.toFixed(2)}\n应付金额：¥${payableAmount.toFixed(2)}\n\n支付后可开启与家长的聊天。\n试课成功后信息费归平台收取；试课不满意则信息费全额退回给您（所用优惠券一并返还），聊天权限关闭。`
				: `支付${this.infoFeeAmount}元信息费（= 课时费 × 2，一节 2 小时）后可开启与家长的聊天。\n试课成功后信息费归平台收取；试课不满意则信息费全额退回给您，聊天权限关闭。`

			uni.showModal({
				title: '支付信息费',
				content: confirmContent,
				success: async (res) => {
					if (!res.confirm) return

					this.payingDeposit = true
					uni.showLoading({ title: '创建订单中...', mask: true })

					try {
						const payComponent = this.$refs.pay
						if (payableAmount > 0 && (!payComponent || typeof payComponent.open !== 'function')) {
							throw new Error('支付组件未就绪，请稍后重试')
						}

						const paymentCreate = uniCloud.importObject('payment-create', { customUI: true })
						const orderListRes = await paymentCreate.getOrderList({
							appointment_id: appointmentId,
							payment_type: 'deposit',
							status: 'all',
							page: 1,
							pageSize: 10
						})

						if (orderListRes.code === 0 && orderListRes.data && orderListRes.data.list) {
							const paidOrder = orderListRes.data.list.find(order =>
								order.status === 'paid' || order.status === 'success'
							)
							if (paidOrder) {
								uni.hideLoading()
								this.payingDeposit = false
								uni.showToast({ title: '您已支付过信息费', icon: 'none' })
								await this.loadUserInfo()
								return
							}

							const pendingOrder = !hasCouponPreview && orderListRes.data.list.find(order =>
								order.status === 'pending' || order.status === 'unpaid'
							)
							if (pendingOrder) {
								uni.hideLoading()
								await payExistingOrderWithUniPay(payComponent, {
									order_no: pendingOrder.order_no,
									appointment_id: appointmentId,
									payment_type: 'deposit',
									amount: this.infoFeeAmountCents,
									description: '支付信息费',
									order_id: pendingOrder._id
								})
								return
							}
						}

						uni.hideLoading()
						const payRes = await createAndPayWithUniPay(payComponent, {
							appointment_id: appointmentId,
							payment_type: 'deposit',
							amount: this.infoFeeAmountCents,
							description: '支付信息费',
							user_coupon_id: this.couponPreview ? this.couponPreview.user_coupon_id : null
						})
						if (payRes && payRes.data && payRes.data.zero_pay) {
							if (this.conversationInfo) {
								this.conversationInfo.chat_enabled = true
								this.conversationInfo.teacher_deposit_paid = true
							}
							uni.showToast({ title: '优惠券已抵扣信息费', icon: 'success' })
							this.couponPreview = null
							await this.loadUserInfo()
							await this.refreshMessages()
						}
					} catch (error) {
						uni.hideLoading()
						console.error('支付失败:', error)
						const raw = error && error.message ? String(error.message) : ''
						uni.showToast({
							title: /is not a function/i.test(raw) ? '支付已完成，请刷新页面查看' : (raw || '支付失败，请稍后再试'),
							icon: 'none'
						})
					} finally {
						this.payingDeposit = false
					}
				}
			})
		},
		onPayCreate(res) {
			console.log('[聊天页] 支付订单创建成功:', res)
		},
		async onPaySuccess(res) {
			console.log('[聊天页] uni-pay 支付成功:', res)

			const isPaid = res.has_paid || res.status === 1 || res.user_order_success
			if (!isPaid) {
				console.warn('[聊天页] 支付成功事件但状态异常:', res)
				return
			}

			const order_no = res.order_no || res.pay_order?.order_no
			const out_trade_no = res.out_trade_no
			const custom = res.custom || {}
			const appointmentId = this.appointmentId || custom.appointment_id || this.conversationInfo?.appointment_id

			try {
				const paymentCreate = uniCloud.importObject('payment-create', { customUI: true })
				let finalOrderNo = order_no

				if (!finalOrderNo && appointmentId) {
					const orderListRes = await paymentCreate.getOrderList({
						appointment_id: appointmentId,
						payment_type: 'deposit',
						status: 'all',
						page: 1,
						pageSize: 10
					})
					if (orderListRes.code === 0 && orderListRes.data && orderListRes.data.list && orderListRes.data.list.length > 0) {
						const pendingOrder = orderListRes.data.list.find(order =>
							order.status === 'pending' || order.status === 'unpaid'
						)
						finalOrderNo = pendingOrder ? pendingOrder.order_no : orderListRes.data.list[0].order_no
					}
				}

				if (finalOrderNo) {
					await paymentCreate.mockPaySuccess({
						order_no: finalOrderNo,
						out_trade_no,
						uni_pay_order_no: order_no
					})
				}

				uni.showToast({
					title: '支付成功，聊天功能已开启',
					icon: 'success'
				})

				setTimeout(() => {
					this.loadUserInfo()
					this.refreshMessages()
				}, 1000)
			} catch (error) {
				console.error('[聊天页] 同步支付状态失败:', error)
				uni.showToast({
					title: '支付成功，请刷新页面查看状态',
					icon: 'none'
				})
				setTimeout(() => {
					this.loadUserInfo()
					this.refreshMessages()
				}, 1000)
			}
		},
		onPayFail(err) {
			console.error('[聊天页] 支付失败:', err)
			if (err.errMsg && !err.errMsg.includes('cancel')) {
				uni.showToast({
					title: err.errMsg || '支付失败',
					icon: 'none'
				})
			}
		}
	}
}
</script>

<style scoped>
.conversation-page {
	background: #EDEDED;
	display: flex;
	flex-direction: column;
	height: 100vh;
}

.peer-status {
	display: flex;
	align-items: center;
	justify-content: center;
	height: 56rpx;
	background: #F7F7F7;
}

.peer-dot {
	width: 14rpx;
	height: 14rpx;
	border-radius: 50%;
	background: #C0C4CC;
	margin-right: 10rpx;
}

.peer-dot-on {
	background: #22C55E;
}

.peer-status-text {
	font-size: 22rpx;
	color: #8B919C;
}

.conversation-loading {
	flex: 1;
	display: flex;
	align-items: center;
	justify-content: center;
	background: #EDEDED;
}

.conversation-loading-text {
	font-size: 28rpx;
	color: #8B919C;
}

/* 导航栏 */
.navbar {
	background: #FFFFFF;
	padding-top: var(--status-bar-height, 0);
	border-bottom: 1rpx solid #E5E5E5;
}

.navbar-content {
	height: 88rpx;
	display: flex;
	align-items: center;
	padding: 0 30rpx;
}

.navbar-left {
	width: 60rpx;
	display: flex;
	align-items: center;
}

.navbar-back {
	width: 40rpx;
	height: 40rpx;
	color: #000000;
}

.navbar-center {
	flex: 1;
	display: flex;
	align-items: center;
	justify-content: center;
	margin: 0 20rpx;
}

.navbar-avatar {
	width: 64rpx;
	height: 64rpx;
	border-radius: 8rpx;
	margin-right: 16rpx;
}

.navbar-name {
	font-size: 32rpx;
	font-weight: 500;
	color: #000000;
}

.navbar-right {
	width: 60rpx;
	display: flex;
	align-items: center;
	justify-content: flex-end;
}

.navbar-more {
	width: 40rpx;
	height: 40rpx;
	color: #000000;
}

/* 消息列表 */
.message-scroll {
	flex: 1;
	overflow-y: auto;
}

.message-container {
	padding: 20rpx 0 40rpx 0;
}

.load-more-tip {
	text-align: center;
	padding: 20rpx 0;
	font-size: 24rpx;
	color: #999999;
}


.time-divider {
	text-align: center;
	padding: 30rpx 0;
	font-size: 22rpx;
	color: #999999;
}

.message-wrapper {
	display: flex;
	flex-direction: column;
}

.message-item {
	display: flex;
	align-items: flex-start;
	padding: 0 30rpx;
	margin-bottom: 20rpx;
	width: 100%;
	box-sizing: border-box;
}

.message-item:not(.message-right) {
	justify-content: flex-start;
}

.message-item.message-right {
	justify-content: flex-end;
	margin-left: auto;
	width: auto;
	max-width: 85%;
	padding-right: 30rpx;
	padding-left: 0;
}

.message-avatar {
	width: 80rpx;
	height: 80rpx;
	border-radius: 50%;
	flex-shrink: 0;
	background: #EEF3FF;
}

.message-content-wrapper {
	display: flex;
	flex-direction: column;
	flex: 0 1 auto;
	min-width: 0;
	max-width: 70%;
}

.message-item:not(.message-right) .message-content-wrapper {
	align-items: flex-start;
	margin-left: 20rpx;
	margin-right: 0;
}

.message-item.message-right .message-content-wrapper {
	align-items: flex-end;
	margin-right: 20rpx;
	margin-left: 0;
}

.message-bubble {
	padding: 18rpx 24rpx;
	border-radius: 16rpx;
	word-wrap: break-word;
	word-break: break-all;
	display: inline-block;
	position: relative;
}

.bubble-left {
	background: #FFFFFF;
}

.bubble-right {
	background: #2563EB;
}

.message-text {
	font-size: 34rpx;
	line-height: 1.6;
}

.bubble-left .message-text {
	color: #000000;
}

.bubble-right .message-text {
	color: #FFFFFF;
}

/* 输入栏 */
.input-bar {
	background: #FFFFFF;
	border-top: 1rpx solid #EBEDF0;
	padding-bottom: env(safe-area-inset-bottom);
}

.deposit-card {
	margin: 16rpx 24rpx 20rpx;
	padding: 28rpx;
	background: #FFFFFF;
	border-radius: 24rpx;
	box-shadow: 0 8rpx 24rpx rgba(31, 35, 41, 0.04);
}

.wait-pay-tip {
	padding: 20rpx 32rpx;
	background: #EEF3FF;
}

.wait-pay-tip-text {
	font-size: 24rpx;
	color: #2563EB;
}

.deposit-title {
	display: block;
	font-size: 32rpx;
	font-weight: 600;
	color: #1F2329;
}

.deposit-desc {
	display: block;
	margin: 8rpx 0 20rpx;
	font-size: 24rpx;
	color: #5C6370;
	line-height: 1.5;
}

.deposit-fee-row,
.deposit-coupon-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 16rpx 0;
	border-bottom: 1rpx solid #EBEDF0;
}

.deposit-fee-label {
	font-size: 26rpx;
	color: #8B919C;
}

.deposit-fee-value {
	font-size: 26rpx;
	color: #1F2329;
	font-weight: 600;
}

.deposit-coupon-value {
	display: flex;
	align-items: center;
	max-width: 460rpx;
}

.deposit-coupon-active {
	font-size: 26rpx;
	color: #2563EB;
}

.deposit-coupon-muted {
	font-size: 26rpx;
	color: #999999;
}

.deposit-coupon-arrow {
	font-size: 32rpx;
	color: #BBBBBB;
	margin-left: 8rpx;
}

.deposit-discount-value {
	font-size: 26rpx;
	color: #FA5151;
	font-weight: 600;
}

.deposit-payable-value {
	font-size: 30rpx;
	color: #FA5151;
	font-weight: 600;
}

.deposit-btn {
	margin-top: 20rpx;
	background: #2563EB;
	border-radius: 20rpx;
	padding: 20rpx;
	text-align: center;
}

.deposit-btn-disabled {
	background: #E5E5E5;
	opacity: 0.6;
}

.deposit-btn-text {
	font-size: 28rpx;
	color: #FFFFFF;
}

.input-wrapper {
	display: flex;
	align-items: flex-end;
	padding: 16rpx 20rpx;
	background: #FFFFFF;
	gap: 12rpx;
}

.invite-mini {
	flex-shrink: 0;
	height: 64rpx;
	padding: 0 16rpx;
	border-radius: 16rpx;
	background: #EEF3FF;
	color: #2563EB;
	font-size: 24rpx;
	font-weight: 600;
	line-height: 64rpx;
}

.invite-mini.disabled {
	opacity: 0.5;
}

.input-box {
	flex: 1;
	background: #F4F6F9;
	border-radius: 16rpx;
	padding: 12rpx 20rpx;
	min-height: 64rpx;
	max-height: 200rpx;
}

.input-textarea {
	width: 100%;
	font-size: 32rpx;
	color: #000000;
	line-height: 1.5;
}

.input-placeholder {
	color: #999999;
}

.send-btn {
	width: 100rpx;
	height: 64rpx;
	background: #C6C6C6;
	border-radius: 16rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	flex-shrink: 0;
}

.send-btn-active {
	background: #2563EB;
}

.send-btn-text {
	font-size: 28rpx;
	color: #FFFFFF;
	font-weight: 500;
}

.send-btn:not(.send-btn-active) {
	background: #C6C6C6;
}

.send-btn:not(.send-btn-active) .send-btn-text {
	color: #FFFFFF;
}

/* 空状态 */
.empty-message {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	padding: 200rpx 0;
}

.empty-icon {
	margin-bottom: 40rpx;
}

.empty-text {
	font-size: 28rpx;
	color: #999999;
}

/* CSS图标样式 */
.icon-arrow-left {
	width: 40rpx;
	height: 40rpx;
	position: relative;
	display: inline-block;
	background: transparent;
	box-sizing: border-box;
	overflow: visible;
}
.icon-arrow-left::before {
	content: '';
	position: absolute;
	top: 50%;
	left: 50%;
	transform: translate(-50%, -50%) rotate(45deg);
	width: 16rpx;
	height: 16rpx;
	border-left: 3rpx solid currentColor;
	border-bottom: 3rpx solid currentColor;
}

.icon-more {
	width: 40rpx;
	height: 40rpx;
	position: relative;
	display: inline-block;
	background: transparent;
	box-sizing: border-box;
	overflow: visible;
}
.icon-more::before {
	content: '';
	position: absolute;
	left: 50%;
	top: 50%;
	transform: translate(-150%, -50%);
	width: 6rpx;
	height: 6rpx;
	background: currentColor;
	border-radius: 50%;
}
.icon-more::after {
	content: '';
	position: absolute;
	left: 50%;
	top: 50%;
	transform: translate(-50%, -50%);
	width: 6rpx;
	height: 6rpx;
	background: currentColor;
	border-radius: 50%;
	box-shadow: 12rpx 0 0 currentColor;
}

/* 邀请试课已并入底栏 invite-mini */

/* 试课邀请卡片 */
.message-center {
	justify-content: center;
	margin: 20rpx 0;
}

.trial-invite-card {
	width: 560rpx;
	background-color: #FFFFFF;
	border-radius: 24rpx;
	padding: 32rpx;
	box-shadow: 0 8rpx 24rpx rgba(0, 0, 0, 0.08);
}

.trial-invite-header {
	display: flex;
	align-items: center;
	margin-bottom: 16rpx;
}

.trial-invite-icon {
	font-size: 48rpx;
	margin-right: 12rpx;
}

.trial-invite-title {
	font-size: 32rpx;
	font-weight: 600;
	color: #1F2329;
}

.trial-invite-content {
	margin-bottom: 24rpx;
}

.trial-invite-desc {
	font-size: 26rpx;
	color: #666666;
	line-height: 1.6;
}

.trial-invite-btn {
	width: 100%;
	height: 72rpx;
	background-color: #2563EB;
	border-radius: 20rpx;
	display: flex;
	align-items: center;
	justify-content: center;
}

.trial-invite-btn-text {
	color: #FFFFFF;
	font-size: 28rpx;
	font-weight: 500;
}

.trial-invite-status {
	width: 100%;
	height: 72rpx;
	background-color: #F5F5F5;
	border-radius: 36rpx;
	display: flex;
	align-items: center;
	justify-content: center;
}

.trial-invite-status-text {
	color: #999999;
	font-size: 26rpx;
}

.attendance-clock-card {
	width: 560rpx;
	background-color: #FFFFFF;
	border-radius: 24rpx;
	padding: 28rpx 32rpx;
	box-shadow: 0 8rpx 24rpx rgba(0, 0, 0, 0.08);
}

.attendance-clock-header {
	display: flex;
	align-items: center;
	margin-bottom: 16rpx;
}

.attendance-clock-icon {
	font-size: 40rpx;
	margin-right: 12rpx;
}

.attendance-clock-title {
	font-size: 30rpx;
	font-weight: 600;
	color: #1F2329;
}

.attendance-clock-row {
	display: flex;
	align-items: flex-start;
	margin-bottom: 8rpx;
}

.attendance-clock-label {
	width: 72rpx;
	font-size: 24rpx;
	color: #999999;
	flex-shrink: 0;
}

.attendance-clock-value {
	flex: 1;
	font-size: 24rpx;
	color: #555555;
	line-height: 1.5;
}

.attendance-clock-tip {
	display: block;
	margin-top: 12rpx;
	font-size: 22rpx;
	color: #2563EB;
}

.review-stars {
	display: block;
	margin: 8rpx 0 12rpx;
	font-size: 32rpx;
	color: #F59E0B;
	letter-spacing: 4rpx;
}

.icon-chat {
	width: 120rpx;
	height: 120rpx;
	position: relative;
	display: inline-block;
	background: transparent;
	box-sizing: border-box;
	overflow: visible;
}
.icon-chat::before {
	content: '';
	position: absolute;
	bottom: 0;
	left: 0;
	width: 84rpx;
	height: 60rpx;
	border: 4rpx solid currentColor;
	border-radius: 12rpx 12rpx 12rpx 0;
	background: transparent;
}
.icon-chat::after {
	content: '';
	position: absolute;
	bottom: 8rpx;
	left: 12rpx;
	width: 8rpx;
	height: 8rpx;
	background: currentColor;
	border-radius: 50%;
	box-shadow: 12rpx 0 0 currentColor, 24rpx 0 0 currentColor;
}

.trial-fee-mask {
	position: fixed;
	top: 0;
	left: 0;
	right: 0;
	bottom: 0;
	background: rgba(0, 0, 0, 0.45);
	display: flex;
	align-items: center;
	justify-content: center;
	z-index: 1000;
}

.trial-fee-panel {
	width: 620rpx;
	background: #fff;
	border-radius: 24rpx;
	padding: 40rpx 36rpx;
	box-sizing: border-box;
}

.trial-fee-title {
	display: block;
	font-size: 34rpx;
	font-weight: 600;
	color: #222;
	margin-bottom: 16rpx;
}

.trial-fee-desc {
	display: block;
	font-size: 26rpx;
	color: #888;
	line-height: 1.5;
	margin-bottom: 28rpx;
}

.trial-fee-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin-bottom: 20rpx;
}

.trial-fee-label {
	font-size: 28rpx;
	color: #333;
}

.trial-fee-input {
	width: 200rpx;
	text-align: right;
	font-size: 28rpx;
	border-bottom: 1rpx solid #eee;
	padding: 8rpx 0;
}

.trial-fee-total {
	display: block;
	font-size: 28rpx;
	color: #e54d42;
	margin-bottom: 32rpx;
}

.trial-fee-actions {
	display: flex;
	gap: 20rpx;
}

.trial-fee-btn {
	flex: 1;
	font-size: 28rpx;
	border-radius: 12rpx;
}

.trial-fee-btn-cancel {
	background: #f5f5f5;
	color: #666;
}

.trial-fee-btn-confirm {
	background: #2563EB;
	color: #fff;
}
</style>
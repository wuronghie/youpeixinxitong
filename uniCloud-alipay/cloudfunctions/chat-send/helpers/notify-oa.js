/**
 * 聊天消息写入成功后，向接收方发送服务号「来访预约消息通知」
 * 失败不影响发消息主流程
 */

const { sendNewChat, formatNow, resolveNotifyPersonName, clipThing } = require('wx-oa-client')

const VIEWING_MS = 45 * 1000

function messageTypeText(messageType) {
  const type = String(messageType || 'text')
  if (type === 'image') return '图片'
  if (type === 'voice' || type === 'audio') return '语音'
  if (type === 'location') return '位置'
  return '文字'
}

function previewReason(content, messageType) {
  const type = String(messageType || 'text')
  if (type === 'image') return '发来一张图片'
  if (type === 'voice' || type === 'audio') return '发来一条语音'
  if (type === 'location') return '发来一个位置'
  let text = String(content || '').trim()
  if (!text) return '您有一条新消息'
  if (text.charAt(0) === '{') {
    try {
      const obj = JSON.parse(text)
      text = obj.text || obj.title || obj.tip || obj.content || '您有一条新消息'
    } catch (e) {
      // keep raw
    }
  }
  text = String(text).replace(/\s+/g, ' ').trim()
  // 20 字上限：碰到数字中间就回退，避免金额被截成错误数字（如 240 → 24）
  return clipThing(text, 20) || '您有一条新消息'
}

function isReceiverViewing(conversation, receiverRole) {
  if (!conversation) return false
  const field = receiverRole === 'teacher' ? 'teacher_viewing_at' : 'parent_viewing_at'
  const ts = Number(conversation[field] || 0)
  return ts > 0 && Date.now() - ts < VIEWING_MS
}

/**
 * @param {object} opts
 * @param {object} opts.db
 * @param {string} opts.receiverId
 * @param {string} opts.receiverRole parent|teacher
 * @param {string} opts.senderId
 * @param {string} opts.senderRole
 * @param {string} opts.conversationId
 * @param {string} opts.messageId
 * @param {string} opts.content
 * @param {string} [opts.messageType]
 * @param {number} [opts.sendTime]
 * @param {object} [opts.conversation]
 */
async function notifyChatNewMessageOa({
  db,
  receiverId,
  receiverRole,
  senderId,
  senderRole,
  conversationId,
  conversation,
  messageId,
  content,
  messageType,
  sendTime
} = {}) {
  if (!receiverId || !conversationId) return { skipped: true, reason: 'missing_args' }
  if (isReceiverViewing(conversation, receiverRole)) {
    return { ok: false, skipped: true, reason: 'receiver_viewing' }
  }

  const visitorName = await resolveNotifyPersonName(db, senderId, senderRole)
  const reason = previewReason(content, messageType)
  const timeText = formatNow(sendTime || Date.now())
  const pagepath = receiverRole === 'teacher'
    ? `pages-teacher/chat/conversation?conversationId=${encodeURIComponent(conversationId)}`
    : `pages/chat/conversation?conversationId=${encodeURIComponent(conversationId)}`

  const oaRes = await sendNewChat({
    user_id: receiverId,
    message_id: messageId,
    visitor_name: visitorName,
    message_type_text: messageTypeText(messageType),
    reason,
    visit_time: timeText,
    send_time: timeText,
    pagepath,
    client_msg_id: 'new_chat_' + (messageId || conversationId)
  })

  if (oaRes && !oaRes.ok && !oaRes.skipped) {
    console.warn('[chat-send.notifyOa] 失败', oaRes.errcode, oaRes.errmsg)
  } else {
    console.log('[chat-send.notifyOa] 结果', JSON.stringify(oaRes))
  }
  return oaRes
}

module.exports = {
  notifyChatNewMessageOa
}

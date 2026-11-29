/**
 * 课程办结后给家长和教师发送服务号「预约完成通知」
 */

const { sendAppointmentDone, formatNow } = require('wx-oa-client')

async function notifyAppointmentDoneOa(appointment, time) {
  if (!appointment) return []
  const appointmentId = appointment._id
  const orderNo = String(appointment.appointment_no || appointmentId || '')
  const timeText = formatNow(time || Date.now())
  const targets = [
    {
      user_id: appointment.parent_id,
      role: 'parent',
      pagepath: `pages/appointment/detail?id=${encodeURIComponent(appointmentId)}`
    },
    {
      user_id: appointment.teacher_id,
      role: 'teacher',
      pagepath: `pages-teacher/appointment/detail?id=${encodeURIComponent(appointmentId)}`
    }
  ]
  const results = []
  for (const target of targets) {
    if (!target.user_id) continue
    try {
      const res = await sendAppointmentDone({
        user_id: target.user_id,
        appointment_id: appointmentId,
        order_no: orderNo,
        time: timeText,
        status: '已完成',
        tip: '请及时评价课程',
        pagepath: target.pagepath,
        client_msg_id: `appt_done_${appointmentId}_${target.role}`
      })
      results.push({ role: target.role, ...res })
    } catch (e) {
      console.warn('[appointment-complete.notifyOa]', target.role, e && (e.message || e))
      results.push({ role: target.role, ok: false, errmsg: e && e.message })
    }
  }
  return results
}

module.exports = {
  notifyAppointmentDoneOa
}

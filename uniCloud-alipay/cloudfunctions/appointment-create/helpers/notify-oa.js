/**
 * 家长创建预约成功后，给教师发送服务号「预约订单提醒」
 */

const { sendAppointmentSuccess, formatNow, resolveNotifyPersonName } = require('wx-oa-client')

function formatAppointmentDate(date, startTime) {
  const d = date == null ? '' : String(date).trim()
  let t = startTime == null ? '' : String(startTime).trim()
  if (/^\d{10,13}$/.test(t)) {
    t = formatNow(Number(t)).slice(11)
  } else if (t.length > 5 && t.indexOf(' ') >= 0) {
    t = t.split(' ').pop().slice(0, 5)
  } else {
    t = t.slice(0, 5)
  }
  if (d && t) return `${d} ${t}`
  if (d) return d
  if (t) return t
  return formatNow()
}

function buildProject(subject, courseType) {
  const name = String(subject || '').trim()
  if (name) return name.slice(0, 20)
  return courseType === 'regular' ? '正课' : '试课'
}

async function buildBookerName(db, parentId, studentName) {
  const student = String(studentName || '').trim()
  if (student) return (student + '家长').slice(0, 20)
  if (!db || !parentId) return '家长'
  return resolveNotifyPersonName(db, parentId, 'parent')
}

/**
 * 只通知教师。失败不影响创建预约。
 */
async function notifyAppointmentSuccessOa({
  db,
  appointmentId,
  appointmentNo,
  parentId,
  teacherId,
  courseType,
  date,
  startTime,
  subject,
  amount,
  studentName
} = {}) {
  if (!teacherId) return []
  const orderNo = String(appointmentNo || appointmentId || '').slice(0, 32)
  const project = buildProject(subject, courseType)
  const dateText = formatAppointmentDate(date, startTime)
  const booker = await buildBookerName(db, parentId, studentName)
  const pagepath = `pages-teacher/appointment/detail?id=${encodeURIComponent(appointmentId)}`

  try {
    const res = await sendAppointmentSuccess({
      user_id: teacherId,
      appointment_id: appointmentId,
      order_no: orderNo,
      date: dateText,
      type: courseType === 'regular' ? '正课' : '试课',
      project,
      amount: amount != null ? amount : 0,
      booker,
      pagepath,
      client_msg_id: `appt_ok_${appointmentId}_teacher`
    })
    if (res && !res.ok && !res.skipped) {
      console.warn('[appointment-create.notifyOa] teacher', res.errcode, res.errmsg)
    }
    return [{ role: 'teacher', ...res }]
  } catch (e) {
    console.warn('[appointment-create.notifyOa] teacher', e && (e.message || e))
    return [{ role: 'teacher', ok: false, errmsg: e && e.message }]
  }
}

module.exports = {
  notifyAppointmentSuccessOa
}

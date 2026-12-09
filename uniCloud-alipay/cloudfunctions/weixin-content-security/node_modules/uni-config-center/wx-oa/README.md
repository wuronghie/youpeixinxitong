# 微信服务号（wx-oa）配置说明

## 已启用场景

| 场景 | 模板 | 触发 |
|------|------|------|
| `check_in` | 签到成功通知 | 教师上课打卡 → 通知家长 |
| `check_out` | 签退成功通知 | 教师下课打卡 → 通知家长 |
| `new_chat` | 来访预约消息通知 | 聊天发消息 → 通知对方 |
| `appointment_success` | 预约成功通知 | 家长创建预约成功 → 通知家长与教师 |
| `appointment_done` | 预约成功通知（复用，字段同 `appointment_success`） | 试课成功/试课不满意、正式课完成 → 按角色下发（教师看到课酬+信息费退回，家长看到退款金额+优惠券返还） |
| `class_remind` | 预约到场通知（44710） | 上课前 30 分钟 → 同时通知老师与家长（访客姓名=孩子名字，服务项目=课程类型/科目/时间；通知家长填教师手机号，通知教师填家长手机号） |
| `review_remind` | 来访预约消息通知（暂复用 new_chat 模板） | 下课满 21 小时未评价 → 通知家长：3 小时后将默认好评 |

## 配置项

1. `appid` / `appsecret`：服务号
2. `token` / `encodingAESKey`：消息推送（`wx-oa-push`）
3. `mpAppId`：通知跳转小程序
4. `username`：公众号**原始 ID**（`gh_` 开头），用于小程序「一键关注」打开公众号主页
5. `oaName`：展示用名称
6. `notifyType`：当前 `template`
7. `templates` / `templateDataKeys`：各场景模板 ID 与字段映射

### 一键关注

- 小程序页：`pages/common/follow-oa`
- 家长「我的」/ 教师「常用设置」已加入口
- 接口：`wx.openOfficialAccountProfile`（基础库 ≥ 3.7.10）
- 原始 ID 获取：公众平台 → 设置与开发 → 账号设置 → 账号详情 → **原始 ID**
- 小程序后台还需：设置 → 关注公众号 → 选择该服务号（供 `official-account` 组件）

改完上传：**uni-config-center**、**wx-oa-client**、**wx-oa-notify**、**appointment-create**、**appointment-complete**、**appointment-class-remind**、**appointment-review-timeout**（含定时触发器）。

### 金额显示注意

- `thing` 类字段微信限制 20 字，截断**不会**切在数字中间（如 `¥240.00` 不会被截成 `¥24`）；金额尽量放在文案前部。
- 试课结果通知的金额以支付订单为准：教师看「课酬 + 信息费退回」，家长看「实付 - 教师课酬 = 退回金额」。

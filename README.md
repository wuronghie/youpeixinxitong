# 优培信息通 · 小程序端（test）

家长 / 教师双端的家教服务微信小程序，基于 **uni-app + Vue 3 + uniCloud（支付宝云）**。
家长在这里找老师、约课、支付、评价；教师在这里接单、上课打卡、结算提现。

- 小程序 AppID：`wx920e8bcaa338caf6`
- uni-app 应用标识：`__UNI__863DB44`
- 云空间：`uniCloud-alipay`（支付宝云）
- 仓库分支：`Bounty-feature`
- 后台管理端单独仓库：`houtai`（共用同一云空间，见文末）

---

## 一、功能地图

### 家长端（主包 `pages/`）

| 能力 | 入口 |
|---|---|
| 首页 / 推荐教师 | `pages/index/index` |
| 教师列表、筛选、搜索 | `pages/teacher/list` |
| 教师详情（资料、课表、评价） | `pages/teacher/detail`、`pages-biz/teacher/detail` |
| 创建预约 / 试课报名 | `pages/appointment/create`、`pages-biz/appointment/create` |
| 我的预约、预约详情、支付 | `pages/appointment/list`、`pages/appointment/detail` |
| 课程订单、订单详情、申请退款 | `pages/order/list`、`pages/order/detail`、`pages/order/refund` |
| 与教师聊天 | `pages/chat/list`、`pages/chat/conversation` |
| 我的（资料、优惠券、消息、客服） | `pages/user/index` |
| 我的招募（发布 / 管理需求） | `pages/recruitment/list`、`pages/recruitment/edit` |
| 我的优惠券 | `pages/coupon/list` |
| 发表评价 | `pages/review/create` |
| 完善资料 / 用户协议 / 关注服务号 | `pages/common/register`、`pages/common/agreement`、`pages/common/follow-oa` |

### 教师端（分包 `pages-teacher/`）

| 能力 | 入口 |
|---|---|
| 工作台（今日课程、待办、收入概览） | `pages-teacher/index/index` |
| 预约管理、预约详情、课程日历 | `pages-teacher/appointment/list`、`detail`、`calendar` |
| 主页展示、编辑、时间设置 | `pages-teacher/profile/index`、`edit`、`schedule` |
| 我的课酬、流水、提现 | `pages-teacher/wallet/index`、`income`、`withdraw` |
| 评价管理 | `pages-teacher/review/list` |
| 招募广场（接家长需求） | `pages-teacher/recruitment/list`、`detail` |
| 与家长聊天 | `pages-teacher/chat/list`、`conversation` |
| 我的、系统消息、优惠券 | `pages-teacher/user/index`、`user/messages`、`coupon/list` |

### 分包划分

| root | 作用 |
|---|---|
| `pages-biz` | 主包的高频深页面（教师详情、预约创建/详情、聊天、个人资料等），按 `preloadRule` 预下载 |
| `pages/common` | 完善资料、协议、webview、关注服务号 |
| `pages-teacher` | 教师端全部页面 |
| `pages/order`、`pages/recruitment`、`pages/coupon`、`pages/review`、`pages/payment` | 按业务拆分的轻量分包 |
| `pages/teacher-profiles` | 教师档案增 / 改 / 列表（schema2code 生成，小程序内未挂入口） |

分包加载策略见 `pages.json` 的 `preloadRule`：进入教师列表、预约列表、聊天列表、我的页时，Wi-Fi 下预取 `pages-biz`。

---

## 二、技术栈

| 层 | 选型 |
|---|---|
| 框架 | uni-app（Vue 3，`<script setup>` 与 Options API 并存） |
| 运行端 | 微信小程序（主），H5 / App 保底兼容 |
| 云开发 | uniCloud 支付宝云：云对象（`index.obj.js`）+ 云函数（`index.js`）+ DB Schema |
| 登录 | `uni-id`，微信 `code2Session` 换取 openid，单账号单角色（`parent` / `teacher`） |
| 支付 | `uni-pay`（微信支付），教师课酬走 **微信商家转账** |
| 通知 | 微信服务号模板消息（旧模板）+ uni-push |
| UI | 自定义设计令牌（Youpei 2.0），`uni_modules` 提供表单 / 弹窗 / 图标等基础组件 |

---

## 三、目录结构

```
test/
├── App.vue                      # 全局启动、角标初始化、回前台刷新
├── main.js
├── manifest.json                # 小程序 AppID、权限、分包优化
├── pages.json                   # 路由、分包、预加载、uniIdRouter
├── uni.scss
├── pages/                       # 家长端主包 + 轻量分包
├── pages-biz/                   # 家长端高频深页面分包
├── pages-teacher/               # 教师端分包
├── components/                  # 通用组件（底边栏、试课结算卡、打卡进度等）
├── utils/                       # 前端工具库（见「十、工具库」）
├── common/                      # 全局样式（animate / icon / uni 基础样式）
├── static/                      # 图片与图标资源
├── dist_html/                   # 设计原型（HTML 版页面，含 figma 导出）
├── scripts/                     # 辅助脚本（如 export-h2d.js）
├── uni_modules/                 # uni-id-pages、uni-pay、uni-config-center 等插件
├── uniCloud-alipay/
│   ├── cloudfunctions/          # 云对象 + 云函数 + common 公共模块
│   └── database/                # *.schema.json 数据表结构
├── README.md                    # 本文档
├── 支付和退款流程说明.md
├── 流程检查报告.md
└── 修改记录.md
```

---

## 四、快速开始

### 1. 环境

- HBuilderX 4.x 及以上（含 uniCloud 插件）
- 微信开发者工具
- Node.js 18+（云函数依赖安装用）

### 2. 导入项目

1. HBuilderX → 文件 → 导入 → 从本地目录导入，选择 `test/`
2. `manifest.json` → 微信小程序配置，确认 AppID（或改成你自己的测试号）

### 3. 关联云空间

1. 右键 `uniCloud-alipay` → 关联云服务空间（选择已开通的支付宝云空间）
2. 首次使用需在 [uniCloud 控制台](https://unicloud.dcloud.net.cn/) 开通支付宝云

### 4. 上传公共模块（**顺序很重要**）

`common/` 下的模块被各云对象以 `file:../common/xxx` 引用，必须先于业务云对象上传：

```
common/utils
common/middleware
common/admin-auth
common/chat-notice
common/coupon-issue
common/coupon-restore
common/notify-push
common/wx-mp-sec
common/wx-oa-client
common/uni-stat
```

另外两个来自 `uni_modules` 的公共模块也要先上传：

```
uni_modules/uni-config-center  → common/uni-config-center
uni_modules/uni-id-common      → common/uni-id-common
```

> 依赖 `uni-config-center` 的云函数，其 `node_modules` 里会带一份 `uni-config-center` 副本。
> 修改配置后除了上传公共模块，**还要重新上传这些云函数**，否则读到的是旧配置。

### 5. 初始化数据库

1. `uniCloud-alipay/database` 全选 → 上传所有 Schema
2. 按需执行 `uni-id-permissions.init_data.json`、`uni-id-roles.init_data.json` 初始化权限与角色
3. 首次上线可执行 `init-testdata` / `init-mock-teachers` 灌测试数据（生产环境勿执行）

### 6. 配置中心

需要配置三份 `uni-config-center` 配置：

| 配置 | 路径 | 说明 |
|---|---|---|
| `uni-id` | `common/uni-config-center/uni-id/config.json` | 小程序 appid/secret、token 密钥、密码规则 |
| `uni-pay` | `common/uni-config-center/uni-pay/config.json` | 微信支付商户号、API v3 密钥、证书 |
| `wx-oa` | `common/uni-config-center/wx-oa/config.json` | 服务号 appid/secret、模板 ID 与字段映射 |

`wx-oa` 的场景与字段说明见 `uni_modules/uni-config-center/uniCloud/cloudfunctions/common/uni-config-center/wx-oa/README.md`。

### 7. 运行

HBuilderX → 运行 → 运行到小程序模拟器 → 微信开发者工具。

若使用模拟数据（不连云空间），可在 `utils/mockData.js` 打开 `useMockData()`，页面会自动走 mock 分支。

---

## 五、账号与角色

- 单账号单角色：`uni-id-users.role` 只能是 `parent` 或 `teacher`
- 首次登录必须选择角色；已绑定角色后不允许切换（需注销重注册）
- 角色路由由 `utils/auth.js` 的 `redirectByRole` 决定：
  - `parent` → `pages/index/index`
  - `teacher` → `pages-teacher/index/index`
- 家长资料完整度校验见 `utils/auth.js#checkProfileComplete`：手机号、学生姓名、孩子性别、学生年级缺一不可，缺失会强制跳 `pages/common/register`

---

## 六、云对象清单

> 目录名即云对象名。`index.obj.js` 为云对象，`index.js` 为普通云函数/定时任务。

### 认证与用户

| 云对象 | 主要方法 | 职责 |
|---|---|---|
| `user-login` | `login`、`getUserInfo`、`deleteAccount` | 微信登录、角色绑定、自动发券、注销 |
| `user-profile` | `getUserProfile`、`updateParentProfile`、`saveContactInfo`、`updateTeacherProfile` | 家长/教师资料读写 |
| `user-message` | `getUnreadCount`、`getList`、`markRead`、`markAllRead` | 家长系统消息 |
| `teacher-message` | `getUnreadCount`、`getList`、`markRead`、`markAllRead`、`sendMessage` | 教师系统消息 |
| `uni-id-co` | uni-id 官方对象 | 密码、验证码、token 等基础能力 |
| `invite-center` | `getMyInviteCode`、`acceptInvite` | 邀请码生成与绑定发券 |

### 教师

| 云对象 | 主要方法 |
|---|---|
| `teacher-list` | `getList`、`getDetail`、`search`（科目、年级、学校、经验、价格、地区、标签、排序） |
| `teacher-profile` | 教师档案读写 |
| `teacher-dashboard` | `getOverview`、`checkProfileComplete`、`getProfileDetail` |
| `teacher-schedule` | `getSchedule`、`saveSchedule` |
| `teacher-favorite` | `getParentFavorites`、`addFavorite`、`removeFavorite`、`checkFavorite` |
| `teacher-wallet` | 见「教师结算」 |
| `teacher-review` | `submit`、`getList`、`reply` |

### 预约与上课

| 云对象 | 主要方法 | 职责 |
|---|---|---|
| `appointment-create` | `inviteTrial`、`rejectTrialInvite`、`create`、`createContactRequest` | 试课邀请、正式课创建、联系申请 |
| `appointment-query` | `getParentAppointments`、`getTeacherAppointments`、`getAppointmentDetail`、`getParentOverview`、`confirmAppointment`、`rejectAppointment`、`confirmCompletion`、`listPendingTrialConfirmations`、`checkTrialStatusForParent` | 列表、详情、结算视图、确认 |
| `appointment-confirm` | `getPendingList`、`confirm`、`reject` | 教师确认/拒绝 |
| `appointment-complete` | `confirmTrialSuccess`、`confirmTrialFail`、`requestRefund`、`completeCourse` | 试课结果、完课、自动部分退款 |
| `appointment-attendance` | `clockIn`、`clockOut`、`getStatus` | 教师打卡与到场 |

### 支付与结算

| 云对象 | 主要方法 | 职责 |
|---|---|---|
| `payment-create` | `create`、`mockPaySuccess`、`getOrderList`、`getOrderDetail`、`notify` | 业务订单创建、支付回调 |
| `payment-refund` | `apply`、`teacherReview`、`review`、`getDetail`、`repairTeacherPay`、`adminKpi`、`adminList` | 退款申请、教师审核、平台审核、课酬补打 |
| `teacher-wallet` | `getWallet`、`getTransactions`、`applyWithdraw`、`processWithdraw`、`retryFailedPayout`、`syncWithdrawStatus`、`directPayTeacher`、`settleToWechat` | 钱包、提现、微信商家转账 |
| `uni-pay-co` | uni-pay 官方对象 | 统一下单、退款、回调 |

### 聊天、招募、营销

| 云对象 | 主要方法 |
|---|---|
| `chat-send` | `send`、`getList`、`getMessages`、`getConversation`、`markRead`、`reportPushClientId`、`getUnreadSummary`、`touchViewing`、`pollUpdates` |
| `recruitment-center` | `create`、`update`、`close`、`myList`、`listForTeacher`、`inviteFromRecruitment`、`adminList`、`adminAuditApprove`、`adminAuditReject` |
| `coupon-center` | `getBadge`、`getAvailableCoupons`、`claimMyCoupons`、`previewForAppointment`、`previewForInfoFee`、`adminSearchUsers`、`adminPreviewIssue`、`adminBatchIssue` |
| `review-create` | `create`、`getList`、`getStatistics` |

### 通知与系统

| 云函数 | 触发 | 职责 |
|---|---|---|
| `wx-oa-notify` | 云对象 | 服务号模板消息下发 |
| `wx-oa-push` | 微信服务器回调 | 服务号事件（关注/取关/unionid 绑定） |
| `appointment-class-remind` | 定时 `0 */5 * * * * *` | 上课前 30 分钟提醒家长与教师 |
| `appointment-review-timeout` | 定时 `0 */5 * * * * *` | 下课 21 小时未评价提醒，24 小时默认好评 |
| `content-security` / `weixin-content-security` | 云对象 | 微信 `msg_sec_check` 内容安全 |

### 历史遗留

`get_teachers`、`get_teacher_detail`、`get_chat_list`、`send_message`、`order-*`、`teacher_data`、`parent_data` 等为早期函数，新功能请改用上表的领域云对象，不要继续扩展。

---

## 七、数据表

核心业务表（`uniCloud-alipay/database/`）：

| 表 | 说明 |
|---|---|
| `uni-id-users` | 用户主表，`role` 区分家长/教师，`parent_info` / `teacher_info` 存角色资料 |
| `teacher-profiles` | 教师档案（`teacher_id` 关联用户） |
| `teacher-schedule` | 教师课表与可约时间 |
| `teacher-favorites` | 家长收藏 |
| `appointments` | 预约单（联系申请、试课、正式课共用） |
| `payment-orders` | 业务订单（课程费 / 信息费 / 保证金） |
| `payment-refunds` | 退款记录 |
| `uni-pay-orders` | uni-pay 支付流水 |
| `teacher-wallet` | 教师钱包余额 |
| `teacher-transactions` | 教师收入 / 支出流水 |
| `teacher-withdraw-requests` | 提现单（含子单拆分） |
| `chat-conversations` / `chat-messages` | 会话与消息 |
| `parent-recruitments` / `recruitment-responses` | 家长招募与教师响应 |
| `coupons` / `user-coupons` / `coupon-activities` | 券模板、用户券、自动发券活动 |
| `reviews` | 评价 |
| `system-messages` | 系统消息 |
| `wx-oa-pending-bind` | 服务号关注时尚未有 unionid 的待绑定队列 |
| `system-config` | 运行时配置 |

字段枚举（节选）：

- `appointments.status`：`contact_request` / `trial_invited` / `pending_payment` / `pending_confirm` / `confirmed` / `rejected` / `in_progress` / `completed` / `cancelled` / `refunding` / `refunded`
- `appointments.refund_status`：`pending` / `processing` / `success` / `partial_auto` / `rejected`
- `appointments.trial_result`：`success` / `fail`
- `payment-orders.status`：`pending` / `unpaid` / `paid` / `success` / `refunding` / `refunded` / `settled` / `cancelled`
- `teacher-withdraw-requests.status`：`pending` / `wait_confirm` / `completed` / `failed`

---

## 八、核心业务流程

### 1. 家长联系教师

```
教师详情 → 联系老师（createContactRequest）
  → 生成 appointments 记录（status = contact_request）
  → 创建 chat-conversations（chat_enabled = false）
  → 教师支付信息费后 chat_enabled = true，双方可发消息
```

聊天发送由 `chat-send.send` 统一处理：写 `chat-messages`、更新会话未读数、推送 uni-push、触发服务号 `new_chat` 通知（对方不在线时）。

### 2. 试课流程

```
教师发起试课邀请 inviteTrial（status = trial_invited）
  → 家长接受并填写信息
  → 家长支付试课费（status = pending_payment → paid，pending_confirm）
  → 教师确认（appointment-confirm.confirm → confirmed）
  → 上课打卡（appointment-attendance.clockIn / clockOut）
  → 教师提交完课（appointment-complete.completeCourse）
  → 家长确认结果：
       confirmTrialSuccess → 教师得试课金额 100%
       confirmTrialFail    → 教师得试课原价 70%，家长退「实付 - 教师所得」，
                             信息费退回教师，券抵扣部分由平台承担并返券
```

试课 **只能由教师发起邀请**，家长不能自行下单试课。结算口径集中在
`appointment-complete/helpers/trial-settlement.js`，前端展示用 `components/TrialSettlementCard.vue`。

### 3. 正式课程

联系过教师后，家长可创建正式课预约 → 支付 → 教师确认 → 打卡上课 → 教师完课 → 家长确认完课 → 评价。

### 4. 退款

```
家长申请（payment-refund.apply）
  → 教师审核（teacherReview，可选）
  → 平台审核（后台 / payment-refund.review）
  → uni-pay-co.refund() 实际退款
```

退款金额口径与试课结算保持一致：优先使用结算时落库的 `teacher_income`，
避免「用券按实付算」导致教师课酬算错；用券抵扣部分返还用户券，做幂等。

### 5. 教师结算与提现

```
课程完成 → 课酬入账（teacher-wallet / teacher-transactions）
  → 教师申请提现 applyWithdraw（创建 teacher-withdraw-requests）
  → 后台处理 processWithdraw → 微信商家转账
  → 单笔超过上限（默认 200 元）自动拆分为多张子单（transfer-split.js）
  → 逐笔对账：paid_amount / credited_bills，支持部分到账
  → status: pending → wait_confirm → completed（失败为 failed，可重试）
```

`retryFailedPayout` 会先 `resolvePayoutTeacher`：历史数据里 `teacher_id` 可能存的是
`teacher-profiles._id`，需要解析成 `uni-id-users._id` 才能打款。

### 6. 账号注销后的数据独立性

家长或教师注销后，预约与聊天记录**不删除**，只打脱敏标记：

- `appointments.parent_account_deleted` / `teacher_account_deleted`
- `chat-conversations.parent_account_deleted` / `teacher_account_deleted`

对方的列表仍可见历史记录，页面提示「账号已注销」，聊天入口关闭。

---

## 九、通知与角标

### 服务号模板（旧模板）

| 场景 | 触发 |
|---|---|
| `check_in` | 教师上课打卡 → 通知家长 |
| `check_out` | 教师下课打卡 → 通知家长 |
| `new_chat` | 聊天发消息 → 通知对方 |
| `appointment_success` | 预约创建成功 → 通知家长与教师 |
| `appointment_done` | 试课成功/失败、正式课完成 → 按角色下发不同文案 |
| `class_remind` | 上课前 30 分钟 → 家长与教师各一条 |
| `review_remind` | 下课 21 小时未评价 → 通知家长 3 小时后默认好评 |

### 角标（`utils/badges.js`）

单一数据源，统一聊天未读、系统通知未读、优惠券新到账三个数字：

- 订阅：`onBadges(cb)`；主动刷新：`refreshBadges({ role, force })`
- 查看后消失：`markBadgesSeen('coupon')` / `markBadgesSeen('system')`
- 刷新时机：App 回前台、任意带底边栏页面挂载、收到推送、已读操作后
- 底边栏（`ParentTabBar` / `TeacherTabBar`）、我的页、券包页均已接入

---

## 十、工具库（`utils/`）

| 文件 | 作用 |
|---|---|
| `auth.js` | 登录态、token 持久化、角色跳转、资料完整度校验 |
| `displayName.js` | 展示名解析，过滤「微信用户」等占位昵称 |
| `badges.js` | 角标中心 |
| `chatPush.js` | uni-push 上报 clientId、消息处理 |
| `chatPoll.js` | 会话轮询 |
| `coupons.js` | 券缓存与角标联动 |
| `pendingInvite.js` | 消费本地待处理邀请码（扫码/分享进入） |
| `oaFollow.js` / `oaBind.js` | 服务号关注引导与 unionid 绑定 |
| `wxPhone.js` | 微信手机号快速验证与同步 |
| `location.js` / `mapConfig.js` / `reverseGeocode.js` | 定位、地图、逆地理编码 |
| `imageConfig.js` | 默认头像、图标、云文件地址解析 |
| `pullRefreshMixin.js` / `pagePullDownRefresh.js` | 下拉刷新封装 |
| `trialConfirmReminder.js` | 待确认试课提醒 |
| `appPushMixin.js` | App 推送类型订阅 |
| `subpackageRedirect.js` | 分包页面跳转兼容 |

### 展示名规则

微信授权已不返回真实昵称，`uni-id` 早期会写入「微信用户」。展示层统一走 `pickRealName`：

```
parent_info.real_name > nickname > wx_nickname > username > 脱敏手机号 > 兜底文案
```

占位值（微信用户 / 用户 / 家长 / 教师 / 未命名）一律跳过。
家长姓名在 `pages/common/register` 收集（小程序 `type="nickname"` 可一键填微信昵称），
`user-profile.updateParentProfile` 同时落库 `parent_info.real_name` 与 `nickname`。

---

## 十一、代码规范

细则见 `.cursor/rules/`：

- `00-project-overview.mdc`：仓库分工，云资源统一在 `test`
- `01-module-architecture.mdc`：领域模块与云对象对应关系，页面 → API → 云对象 → DB
- `02-naming-conventions.mdc`：目录 kebab-case、组件 PascalCase、DB 字段 snake_case、枚举 snake_case
- `60-code-quality.mdc`：最小 diff、DRY、删除优于注释、文件行数上限、提交信息格式

要点：

- 页面不直接写 DB 操作，一律经云对象
- 不修改 `uni_modules/` 内插件源码
- 跨模块不直接读写他人数据表，通过云对象方法调用
- 业务逻辑禁止用条件编译，条件编译只用于平台差异

---

## 十二、部署清单

改完代码后按依赖顺序上传：

1. `common/*` 公共模块（有新依赖时）
2. `uni-config-center`（配置变更时）
3. 业务云对象：`user-login`、`user-profile`、`appointment-*`、`payment-*`、`coupon-center`、`teacher-wallet`、`chat-send`、`user-message`、`teacher-message`、`recruitment-center`、`invite-center`
4. 定时任务：`appointment-class-remind`、`appointment-review-timeout`（含触发器）
5. Schema 变更：上传对应 `*.schema.json`
6. 小程序：HBuilderX 发行 → 小程序-微信 → 上传，再在微信公众平台提审

> 依赖 `uni-config-center` 的云函数在 `node_modules` 内有配置副本，改了配置必须**重新上传云函数**。

---

## 十三、常见问题

**Q：登录后一直提示「请完善资料」？**
检查 `uni-id-users` 的 `parent_info` 是否有 `student_name`、`student_gender`、`student_grade`，以及 `phone` 是否已绑定。缺任一项都会被强制跳转 `pages/common/register`。

**Q：聊天发不出消息？**
先看 `chat-conversations.chat_enabled`。教师未支付信息费时为 `false`，属于业务设计。

**Q：服务号通知收不到？**
按序排查：`wx-oa` 配置的模板 ID 是否正确 → `wx_openid.h5` 是否已绑定（关注服务号时通过 unionid 补绑）→ `wx-oa-notify` 日志 → 模板字段是否超长（`thing` 限 20 字）。

**Q：教师提现失败 / 后台提示「用户信息不存在」？**
历史数据显示 `teacher_id` 存的是 `teacher-profiles._id`，`teacher-wallet.resolvePayoutTeacher` 会做兼容解析。仍失败时检查微信商家转账 IP 白名单与商户余额。

**Q：优惠券要删除小程序重进才到账？**
打开券包会调用 `coupon-center.claimMyCoupons` 幂等补发，正常情况下无需重启。仍未到账时检查 `coupon-activities` 是否启用、`user-coupons` 是否已有未使用同模板券。

**Q：家长「我的」页显示的不是真实姓名？**
确认是否填写了家长姓名（`parent_info.real_name`）。未填写时按规则显示脱敏手机号，这是预期行为。

---

## 十四、相关文档

- [`支付和退款流程说明.md`](./支付和退款流程说明.md)：支付、退款、订单状态逐步说明
- [`流程检查报告.md`](./流程检查报告.md)：家长/教师主流程梳理与历史问题
- [`修改记录.md`](./修改记录.md)：按模块记录的版本改动
- `uni_modules/uni-config-center/.../wx-oa/README.md`：服务号模板配置
- `uniCloud-alipay/cloudfunctions/wx-oa-notify/README.md`、`wx-oa-push/README.md`：通知与回调说明
- 后台端：[`houtai`](../houtai)（uni-admin，共用同一云空间）

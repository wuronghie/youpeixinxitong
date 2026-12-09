"use strict";
Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
const common_vendor = require("./common/vendor.js");
const utils_trialConfirmReminder = require("./utils/trialConfirmReminder.js");
const utils_chatPush = require("./utils/chatPush.js");
const utils_oaBind = require("./utils/oaBind.js");
const utils_oaFollow = require("./utils/oaFollow.js");
const utils_pendingInvite = require("./utils/pendingInvite.js");
const utils_coupons = require("./utils/coupons.js");
const utils_badges = require("./utils/badges.js");
const utils_pagePullDownRefresh = require("./utils/pagePullDownRefresh.js");
if (!Math) {
  "./pages/index/index.js";
  "./pages/login/index.js";
  "./pages/teacher/list.js";
  "./pages/teacher/detail.js";
  "./pages/appointment/create.js";
  "./pages/appointment/list.js";
  "./pages/appointment/detail.js";
  "./pages/chat/list.js";
  "./pages/chat/conversation.js";
  "./pages/user/index.js";
  "./pages-biz/teacher/detail.js";
  "./pages-biz/appointment/create.js";
  "./pages-biz/appointment/detail.js";
  "./pages-biz/chat/conversation.js";
  "./pages-biz/user/profile.js";
  "./pages-biz/user/collection.js";
  "./pages-biz/user/messages.js";
  "./pages/common/register.js";
  "./pages/common/agreement.js";
  "./pages/common/webview.js";
  "./pages/common/follow-oa.js";
  "./pages-teacher/index/index.js";
  "./pages-teacher/appointment/list.js";
  "./pages-teacher/appointment/detail.js";
  "./pages-teacher/appointment/calendar.js";
  "./pages-teacher/profile/index.js";
  "./pages-teacher/profile/edit.js";
  "./pages-teacher/profile/schedule.js";
  "./pages-teacher/wallet/index.js";
  "./pages-teacher/wallet/income.js";
  "./pages-teacher/wallet/withdraw.js";
  "./pages-teacher/coupon/list.js";
  "./pages-teacher/review/list.js";
  "./pages-teacher/recruitment/list.js";
  "./pages-teacher/recruitment/detail.js";
  "./pages-teacher/chat/list.js";
  "./pages-teacher/chat/conversation.js";
  "./pages-teacher/user/index.js";
  "./pages-teacher/user/messages.js";
  "./pages/order/list.js";
  "./pages/order/detail.js";
  "./pages/order/refund.js";
  "./pages/recruitment/list.js";
  "./pages/recruitment/edit.js";
  "./pages/coupon/list.js";
  "./pages/review/create.js";
  "./pages/payment/result.js";
  "./uni_modules/uni-pay/pages/success/success.js";
  "./uni_modules/uni-pay/pages/pay-desk/pay-desk.js";
  "./pages/teacher-profiles/add.js";
  "./pages/teacher-profiles/edit.js";
  "./pages/teacher-profiles/list.js";
}
const _sfc_main = {
  onLaunch: function() {
    common_vendor.index.__f__("log", "at App.vue:12", "[App] Launch → 初始化 push 监听与 cid 绑定");
    utils_chatPush.setupChatPushListener();
    utils_chatPush.bindPushClientId().then((ok) => {
      common_vendor.index.__f__("log", "at App.vue:15", "[App] 启动绑定 cid 结果=", ok);
    });
    utils_oaBind.syncOaBind({ force: true });
  },
  onShow: function() {
    common_vendor.index.__f__("log", "at App.vue:20", "[App] Show → 重新绑定 cid，拉取一次未读");
    utils_chatPush.bindPushClientId().then((ok) => {
      common_vendor.index.__f__("log", "at App.vue:22", "[App] Show 绑定 cid 结果=", ok);
    });
    if (common_vendor.index.getStorageSync("uni_id_token")) {
      utils_badges.refreshBadges({ force: true });
    }
    utils_oaBind.syncOaBind().then(() => {
      utils_oaFollow.promptFollowOfficialAccount({ delayMs: 400 });
    });
    if (common_vendor.index.getStorageSync("uni_id_token")) {
      const role = (common_vendor.index.getStorageSync("userInfo") || {}).role || "";
      utils_pendingInvite.consumePendingInviteCode().then(() => utils_coupons.claimPendingCoupons(role)).then(() => utils_badges.refreshBadges({ role, force: true })).catch((err) => common_vendor.index.__f__("warn", "at App.vue:39", "[App] 优惠券自愈失败:", err));
    }
    setTimeout(() => {
      utils_trialConfirmReminder.checkPendingTrialConfirmReminder();
    }, 600);
  },
  onHide: function() {
    common_vendor.index.__f__("log", "at App.vue:46", "App Hide");
  }
};
function createApp() {
  const app = common_vendor.createSSRApp(_sfc_main);
  app.mixin(utils_pagePullDownRefresh.pagePullDownRefreshMixin);
  return {
    app
  };
}
createApp().app.mount("#app");
exports.createApp = createApp;
//# sourceMappingURL=../.sourcemap/mp-weixin/app.js.map

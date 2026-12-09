"use strict";
const common_vendor = require("../common/vendor.js");
const utils_coupons = require("./coupons.js");
async function consumePendingInviteCode() {
  const code = common_vendor.index.getStorageSync("pending_invite_code");
  if (!code)
    return 0;
  const token = common_vendor.index.getStorageSync("uni_id_token");
  const userInfo = common_vendor.index.getStorageSync("userInfo") || {};
  const role = userInfo.role;
  if (!token || !userInfo.uid || role !== "parent" && role !== "teacher") {
    return 0;
  }
  try {
    const inviteCenter = common_vendor.tr.importObject("invite-center", { customUI: true });
    const res = await inviteCenter.acceptInvite({ invite_code: String(code).trim().toUpperCase() });
    common_vendor.index.removeStorageSync("pending_invite_code");
    if (res && res.code === 0) {
      const issued = Number(res.data && res.data.issued_count || 0);
      if (issued > 0) {
        utils_coupons.invalidateCouponCache();
        common_vendor.index.__f__("log", "at utils/pendingInvite.js:33", "[pendingInvite] 邀请券已到账:", issued);
      }
      return issued;
    }
    common_vendor.index.__f__("warn", "at utils/pendingInvite.js:37", "[pendingInvite] 邀请码绑定失败:", res && res.message);
  } catch (e) {
    common_vendor.index.__f__("warn", "at utils/pendingInvite.js:40", "[pendingInvite] 消费邀请码异常:", e && (e.message || e));
  }
  return 0;
}
exports.consumePendingInviteCode = consumePendingInviteCode;
//# sourceMappingURL=../../.sourcemap/mp-weixin/utils/pendingInvite.js.map

"use strict";
const common_vendor = require("../common/vendor.js");
const STATE_KEY = "app_badges";
const COUPON_SEEN_KEY = "coupon_badge_seen_at";
const MIN_INTERVAL = 3e3;
const state = {
  chat: 0,
  system: 0,
  coupon: 0,
  updated_at: 0
};
let inFlight = null;
const listeners = /* @__PURE__ */ new Set();
function log(...args) {
  common_vendor.index.__f__("log", "at utils/badges.js:24", "[badges]", ...args);
}
function readState() {
  try {
    const cached = common_vendor.index.getStorageSync(STATE_KEY);
    if (cached && typeof cached === "object") {
      state.chat = Math.max(0, Number(cached.chat) || 0);
      state.system = Math.max(0, Number(cached.system) || 0);
      state.coupon = Math.max(0, Number(cached.coupon) || 0);
      state.updated_at = Number(cached.updated_at) || 0;
    }
  } catch (e) {
  }
  return { ...state };
}
function persist() {
  try {
    common_vendor.index.setStorageSync(STATE_KEY, { ...state });
  } catch (e) {
  }
}
function notify(source) {
  const snapshot = { ...state, source };
  const total = state.chat + state.system + state.coupon;
  try {
    common_vendor.index.setStorageSync("chat_unread_count", state.chat);
  } catch (e) {
  }
  persist();
  log("分发角标", snapshot, "total=", total);
  listeners.forEach((fn) => {
    try {
      fn(snapshot);
    } catch (e) {
      common_vendor.index.__f__("warn", "at utils/badges.js:64", "[badges] 监听执行失败:", e);
    }
  });
  try {
    common_vendor.index.$emit("app:badges", snapshot);
  } catch (e) {
  }
}
function getBadges() {
  return { ...state };
}
function onBadges(handler) {
  if (typeof handler !== "function")
    return;
  listeners.add(handler);
}
function offBadges(handler) {
  if (!handler)
    return;
  listeners.delete(handler);
}
function setBadge(key, value) {
  if (!(key in state))
    return;
  const n = Math.max(0, Number(value) || 0);
  if (state[key] === n)
    return;
  state[key] = n;
  state.updated_at = Date.now();
  notify(key);
}
function getCouponSeenAt() {
  try {
    return Math.max(0, Number(common_vendor.index.getStorageSync(COUPON_SEEN_KEY) || 0));
  } catch (e) {
    return 0;
  }
}
function resetBadges() {
  state.chat = 0;
  state.system = 0;
  state.coupon = 0;
  state.updated_at = 0;
  notify("reset");
}
function markBadgesSeen(key) {
  if (key === "coupon") {
    try {
      common_vendor.index.setStorageSync(COUPON_SEEN_KEY, Date.now());
    } catch (e) {
    }
  }
  if (key === "coupon" || key === "system") {
    setBadge(key, 0);
  }
}
function getStoredRole() {
  try {
    const info = common_vendor.index.getStorageSync("userInfo") || {};
    const raw = info.role;
    const list = Array.isArray(raw) ? raw : [raw];
    if (list.includes("teacher"))
      return "teacher";
    if (list.includes("parent"))
      return "parent";
    return "";
  } catch (e) {
    return "";
  }
}
async function fetchChat(role) {
  if (!role)
    return null;
  const chatSend = common_vendor.tr.importObject("chat-send", { customUI: true });
  const res = await chatSend.pollUpdates({ mode: "badge" });
  if (res && res.code === 0) {
    return Math.max(0, Number(res.data && res.data.unreadMessages) || 0);
  }
  return null;
}
async function fetchSystem(role) {
  if (!role)
    return null;
  const name = role === "teacher" ? "teacher-message" : "user-message";
  const obj = common_vendor.tr.importObject(name, { customUI: true });
  const res = await obj.getUnreadCount();
  if (res && res.code === 0) {
    return Math.max(0, Number(res.data && res.data.unread) || 0);
  }
  return null;
}
async function fetchCoupon() {
  const couponCenter = common_vendor.tr.importObject("coupon-center", { customUI: true });
  const res = await couponCenter.getBadge({ seen_at: getCouponSeenAt() });
  if (res && res.code === 0) {
    return Math.max(0, Number(res.data && res.data.pending) || 0);
  }
  return null;
}
function refreshBadges({ role, force = false, only = "" } = {}) {
  const targetRole = role || getStoredRole();
  if (!targetRole)
    return Promise.resolve(getBadges());
  if (!common_vendor.index.getStorageSync("uni_id_token"))
    return Promise.resolve(getBadges());
  if (inFlight)
    return inFlight;
  if (!force && Date.now() - state.updated_at < MIN_INTERVAL && state.updated_at > 0) {
    return Promise.resolve(getBadges());
  }
  readState();
  inFlight = (async () => {
    const tasks = [];
    if (!only || only === "chat") {
      tasks.push(
        fetchChat(targetRole).then((n) => {
          if (n !== null)
            state.chat = n;
        }).catch((e) => common_vendor.index.__f__("warn", "at utils/badges.js:202", "[badges] 刷新聊天未读失败:", e))
      );
    }
    if (!only || only === "system") {
      tasks.push(
        fetchSystem(targetRole).then((n) => {
          if (n !== null)
            state.system = n;
        }).catch((e) => common_vendor.index.__f__("warn", "at utils/badges.js:209", "[badges] 刷新系统通知失败:", e))
      );
    }
    if (!only || only === "coupon") {
      tasks.push(
        fetchCoupon().then((n) => {
          if (n !== null)
            state.coupon = n;
        }).catch((e) => common_vendor.index.__f__("warn", "at utils/badges.js:216", "[badges] 刷新优惠券角标失败:", e))
      );
    }
    await Promise.all(tasks);
    state.updated_at = Date.now();
    notify("refresh");
    return getBadges();
  })();
  const done = inFlight.finally(() => {
    inFlight = null;
  });
  inFlight = done;
  return done;
}
function hintBadge(key) {
  if (!(key in state))
    return;
  if (key === "coupon") {
    refreshBadges({ only: "coupon", force: true });
    return;
  }
  setBadge(key, state[key] + 1);
  refreshBadges({ only: key, force: true });
}
readState();
exports.getBadges = getBadges;
exports.hintBadge = hintBadge;
exports.markBadgesSeen = markBadgesSeen;
exports.offBadges = offBadges;
exports.onBadges = onBadges;
exports.refreshBadges = refreshBadges;
exports.resetBadges = resetBadges;
exports.setBadge = setBadge;
//# sourceMappingURL=../../.sourcemap/mp-weixin/utils/badges.js.map

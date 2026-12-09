"use strict";
const common_vendor = require("../common/vendor.js");
const PENDING_KEY = "just_issued_coupons";
const CACHE_KEY = "cached_available_coupons";
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function invalidateCouponCache() {
  common_vendor.index.removeStorageSync(CACHE_KEY);
  common_vendor.index.removeStorageSync(PENDING_KEY);
}
function persistIssuedCoupons({ count = 0, names = [], role = "" } = {}) {
  if (!count)
    return;
  common_vendor.index.removeStorageSync(CACHE_KEY);
  common_vendor.index.setStorageSync(PENDING_KEY, {
    at: Date.now(),
    count,
    names: Array.isArray(names) ? names : [],
    role
  });
}
function getPendingIssuedCoupons() {
  const data = common_vendor.index.getStorageSync(PENDING_KEY);
  if (!data || !data.at)
    return null;
  if (Date.now() - data.at > 5 * 60 * 1e3) {
    common_vendor.index.removeStorageSync(PENDING_KEY);
    return null;
  }
  return data;
}
function getCachedAvailableCoupons(role) {
  const cache = common_vendor.index.getStorageSync(CACHE_KEY);
  if (!cache || cache.role !== role || !Array.isArray(cache.list))
    return [];
  if (Date.now() - (cache.at || 0) > 2 * 60 * 1e3)
    return [];
  return cache.list;
}
async function fetchAvailableCoupons(role) {
  const couponCenter = common_vendor.tr.importObject("coupon-center", { customUI: true });
  const pending = getPendingIssuedCoupons();
  const waiting = !!(pending && (!pending.role || pending.role === role) && pending.count > 0);
  const attempts = waiting ? 4 : 1;
  let list = [];
  let message = "";
  let issued = 0;
  for (let i = 0; i < attempts; i++) {
    if (i > 0) {
      await sleep(400 * i);
    }
    const res = await couponCenter.getAvailableCoupons({ role });
    if (res && res.code === 0 && res.data && Array.isArray(res.data.list)) {
      list = res.data.list;
      issued += Number(res.data.issued || 0);
      if (list.length)
        break;
    } else if (res && res.message) {
      message = res.message;
    }
  }
  if (issued > 0) {
    common_vendor.index.removeStorageSync(PENDING_KEY);
  }
  if (list.length) {
    common_vendor.index.removeStorageSync(PENDING_KEY);
    common_vendor.index.setStorageSync(CACHE_KEY, { role, list, at: Date.now() });
  } else if (issued > 0) {
    common_vendor.index.removeStorageSync(CACHE_KEY);
  }
  return { list, message, waiting, issued };
}
async function claimPendingCoupons(role) {
  try {
    const couponCenter = common_vendor.tr.importObject("coupon-center", { customUI: true });
    const res = await couponCenter.claimMyCoupons({ role });
    if (res && res.code === 0 && res.data) {
      const issued = Number(res.data.issued || 0);
      if (issued > 0)
        invalidateCouponCache();
      return issued;
    }
  } catch (e) {
    common_vendor.index.__f__("warn", "at utils/coupons.js:103", "[coupons] claim pending failed:", e);
  }
  return 0;
}
function prefetchAvailableCoupons(role) {
  if (role !== "parent" && role !== "teacher")
    return;
  setTimeout(() => {
    fetchAvailableCoupons(role).catch((err) => {
      common_vendor.index.__f__("warn", "at utils/coupons.js:112", "[coupons] prefetch failed:", err);
    });
  }, 400);
}
exports.claimPendingCoupons = claimPendingCoupons;
exports.fetchAvailableCoupons = fetchAvailableCoupons;
exports.getCachedAvailableCoupons = getCachedAvailableCoupons;
exports.getPendingIssuedCoupons = getPendingIssuedCoupons;
exports.invalidateCouponCache = invalidateCouponCache;
exports.persistIssuedCoupons = persistIssuedCoupons;
exports.prefetchAvailableCoupons = prefetchAvailableCoupons;
//# sourceMappingURL=../../.sourcemap/mp-weixin/utils/coupons.js.map

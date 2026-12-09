"use strict";
const PLACEHOLDER_NAMES = ["微信用户", "用户", "家长", "家长用户", "游客", "老师", "教师", "未命名教师", "未命名"];
function isPlaceholderName(value) {
  const name = String(value || "").trim();
  if (!name)
    return true;
  return PLACEHOLDER_NAMES.includes(name);
}
function pickRealName(...candidates) {
  for (const item of candidates) {
    if (!isPlaceholderName(item))
      return String(item).trim();
  }
  return "";
}
function maskPhone(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length !== 11)
    return "";
  return `${digits.slice(0, 3)}****${digits.slice(-4)}`;
}
function resolveDisplayName({ names = [], phone = "", fallback = "" } = {}) {
  const name = pickRealName(...names);
  if (name)
    return name;
  const masked = maskPhone(phone);
  if (masked)
    return masked;
  return fallback;
}
exports.pickRealName = pickRealName;
exports.resolveDisplayName = resolveDisplayName;
//# sourceMappingURL=../../.sourcemap/mp-weixin/utils/displayName.js.map

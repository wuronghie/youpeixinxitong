"use strict";
const CDN_BASE_URL = "https://env-00jy6xwsp3a5.normal.cloudstatic.cn";
function getStaticImageUrl(path) {
  if (path && (path.startsWith("http://") || path.startsWith("https://"))) {
    return path;
  }
  if (path && path.startsWith("/static/")) {
    return `${CDN_BASE_URL}${path}`;
  }
  if (path && path.startsWith("static/")) {
    return `${CDN_BASE_URL}/${path}`;
  }
  return path;
}
function resolveCloudFileUrl(fileId) {
  if (!fileId || typeof fileId !== "string")
    return "";
  if (/^https?:\/\//i.test(fileId) || fileId.startsWith("wxfile://") || fileId.startsWith("data:")) {
    return fileId;
  }
  if (fileId.startsWith("/static/") || fileId.startsWith("static/")) {
    return getStaticImageUrl(fileId);
  }
  if (fileId.startsWith("cloud://")) {
    const body = fileId.slice("cloud://".length);
    const slash = body.indexOf("/");
    if (slash > 0) {
      const spaceId = body.slice(0, slash);
      const path = body.slice(slash);
      if (CDN_BASE_URL.indexOf(spaceId) !== -1) {
        return `${CDN_BASE_URL}${path}`;
      }
    }
  }
  return "";
}
function displayImageUrl(fileId, fallback = "") {
  return resolveCloudFileUrl(fileId) || fallback || "";
}
function getLogoUrl() {
  return getStaticImageUrl("/static/logo.png");
}
function getDefaultAvatarUrl() {
  return getStaticImageUrl("/static/default-avatar.png");
}
function getIconUrl(iconName) {
  return getStaticImageUrl(`/static/icons/${iconName}`);
}
function getRecruitmentIconUrl() {
  return getIconUrl("add.png");
}
function getInviteIconUrl() {
  return getIconUrl("yaoqing.png");
}
exports.displayImageUrl = displayImageUrl;
exports.getDefaultAvatarUrl = getDefaultAvatarUrl;
exports.getIconUrl = getIconUrl;
exports.getInviteIconUrl = getInviteIconUrl;
exports.getLogoUrl = getLogoUrl;
exports.getRecruitmentIconUrl = getRecruitmentIconUrl;
exports.resolveCloudFileUrl = resolveCloudFileUrl;
//# sourceMappingURL=../../.sourcemap/mp-weixin/utils/imageConfig.js.map

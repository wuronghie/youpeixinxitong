/**
 * 图片资源配置
 * 所有图片已上传到CDN，使用URL引入
 * 
 * 使用说明：
 * - static文件夹已删除，所有图片都从CDN加载
 * - 使用 getStaticImageUrl() 函数将 /static/ 路径转换为CDN URL
 */

// ========== CDN配置 ==========
// uniCloud云存储下载域名
// const CDN_BASE_URL = 'https://mp-feefb659-358b-4c0f-938b-e3764472432b.cdn.bspapp.com' //阿里云
const CDN_BASE_URL = 'https://env-00jy6xwsp3a5.normal.cloudstatic.cn' //支付宝云
// =============================

/**
 * 将 static 路径转换为CDN URL
 * @param {String} path 图片路径（如：/static/logo.png 或 /static/icons/xxx.png）
 * @returns {String} 完整的CDN URL
 */
export function getStaticImageUrl(path) {
  // 如果已经是完整URL（http:// 或 https://），直接返回
  if (path && (path.startsWith('http://') || path.startsWith('https://'))) {
    return path
  }
  
  // 如果是 /static/ 路径，转换为CDN URL
  if (path && path.startsWith('/static/')) {
    return `${CDN_BASE_URL}${path}`
  }
  
  // 如果没有 /static/ 前缀但有 static/，也处理
  if (path && path.startsWith('static/')) {
    return `${CDN_BASE_URL}/${path}`
  }
  
  // 其他情况返回原路径（可能是完整URL或其他格式）
  return path
}

/**
 * 云存储 fileID 转成可给 image 使用的地址。
 * cloud:// 不能直接当图片 src，小程序会把它当成当前页面下的相对路径。
 */
export function resolveCloudFileUrl(fileId) {
  if (!fileId || typeof fileId !== 'string') return ''
  if (/^https?:\/\//i.test(fileId) || fileId.startsWith('wxfile://') || fileId.startsWith('data:')) {
    return fileId
  }
  if (fileId.startsWith('/static/') || fileId.startsWith('static/')) {
    return getStaticImageUrl(fileId)
  }
  if (fileId.startsWith('cloud://')) {
    const body = fileId.slice('cloud://'.length)
    const slash = body.indexOf('/')
    if (slash > 0) {
      const spaceId = body.slice(0, slash)
      const path = body.slice(slash)
      if (CDN_BASE_URL.indexOf(spaceId) !== -1) {
        return `${CDN_BASE_URL}${path}`
      }
    }
  }
  return ''
}

/** 给 image 用：cloud:// 转成 CDN，已是 http 则原样返回 */
export function displayImageUrl(fileId, fallback = '') {
  return resolveCloudFileUrl(fileId) || fallback || ''
}

/**
 * 获取Logo图片URL
 * @returns {String} Logo图片URL
 */
export function getLogoUrl() {
  return getStaticImageUrl('/static/logo.png')
}

/**
 * 获取默认头像URL
 * @returns {String} 默认头像URL
 */
export function getDefaultAvatarUrl() {
  return getStaticImageUrl('/static/default-avatar.png')
}

/**
 * 获取图标URL
 * @param {String} iconName 图标文件名（如：favorite-filled.png）
 * @returns {String} 图标完整URL
 */
export function getIconUrl(iconName) {
  return getStaticImageUrl(`/static/icons/${iconName}`)
}

/**
 * 招募入口图标（底部中间 Tab、「我的招募」、教师工作台「招募广场」）
 * 云存储路径：/static/icons/add.png
 */
export function getRecruitmentIconUrl() {
  return getIconUrl('add.png')
}

/**
 * 邀请入口图标（我的邀请码、填写好友邀请码）
 * 云存储路径：/static/icons/yaoqing.png
 */
export function getInviteIconUrl() {
  return getIconUrl('yaoqing.png')
}

// 导出CDN基础URL，供其他地方使用
export { CDN_BASE_URL }


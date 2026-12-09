"use strict";
const common_vendor = require("../../common/vendor.js");
const utils_mockData = require("../../utils/mockData.js");
const utils_auth = require("../../utils/auth.js");
const utils_imageConfig = require("../../utils/imageConfig.js");
const utils_trialConfirmReminder = require("../../utils/trialConfirmReminder.js");
const utils_appPushMixin = require("../../utils/appPushMixin.js");
const utils_chatPush = require("../../utils/chatPush.js");
const utils_coupons = require("../../utils/coupons.js");
const utils_badges = require("../../utils/badges.js");
const utils_displayName = require("../../utils/displayName.js");
const ParentTabBar = () => "../../components/ParentTabBar.js";
const defaultAvatar = utils_imageConfig.getDefaultAvatarUrl();
const _sfc_main = {
  name: "ParentUserCenter",
  mixins: [utils_appPushMixin.createAppPushMixin([utils_chatPush.APP_PUSH_TYPES.SYSTEM_MESSAGE, utils_chatPush.APP_PUSH_TYPES.APPOINTMENT_UPDATE])],
  components: {
    ParentTabBar
  },
  data() {
    return {
      recruitmentIcon: utils_imageConfig.getRecruitmentIconUrl(),
      inviteIcon: utils_imageConfig.getInviteIconUrl(),
      // 是否使用模拟数据（开发测试用）
      useMock: false,
      oaTesting: false,
      // 用户基本信息
      // 包含：uid, nickname, avatar, role, phone 等
      userInfo: {},
      // 用户详细资料（包含家长信息、学生信息等）
      // 从云函数 user-profile.getUserProfile() 获取
      profile: null,
      // 概览数据：预约统计、订单统计、未读消息
      overview: {
        // 预约状态统计
        appointmentStats: {
          total: 0,
          // 预约总数
          pending_payment: 0,
          // 待支付
          pending_confirm: 0,
          // 待确认
          confirmed: 0,
          // 已确认
          in_progress: 0,
          // 进行中
          completed: 0,
          // 已完成
          cancelled: 0
          // 已取消
        },
        // 订单状态统计
        orderStats: {
          pending_payment: 0,
          // 待支付订单数
          refund_processing: 0
          // 退款处理中订单数
        },
        // 未读消息数
        unreadMessages: 0
      },
      // 当前用户的邀请码（用于分享）
      myInviteCode: "",
      boundInviteCode: "",
      inviteBound: false,
      adminWechat: "chen18148503231",
      // 「我的」页红点：系统通知未读、优惠券新到账
      badgeSystem: 0,
      badgeCoupon: 0
    };
  },
  computed: {
    isLoggedIn() {
      return !!(this.userInfo && this.userInfo.uid);
    },
    /**
     * 显示头像
     * 优先级：profile.avatar > userInfo.avatar > 默认头像
     */
    displayAvatar() {
      const raw = this.profile && this.profile.avatar || this.userInfo && this.userInfo.avatar || "";
      return utils_imageConfig.resolveCloudFileUrl(raw) || defaultAvatar;
    },
    /**
     * 显示姓名
     * 优先级：parent_info.real_name > nickname > wx_nickname > 脱敏手机号 > 家长
     * 微信授权已不返回真实昵称，必须过滤「微信用户」等占位值
     */
    displayName() {
      var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k;
      if (!this.isLoggedIn)
        return "游客";
      return utils_displayName.resolveDisplayName({
        names: [
          (_b = (_a = this.profile) == null ? void 0 : _a.parent_info) == null ? void 0 : _b.real_name,
          (_c = this.profile) == null ? void 0 : _c.nickname,
          (_d = this.profile) == null ? void 0 : _d.wx_nickname,
          (_e = this.profile) == null ? void 0 : _e.username,
          (_f = this.userInfo) == null ? void 0 : _f.nickname,
          (_g = this.userInfo) == null ? void 0 : _g.wx_nickname,
          (_h = this.userInfo) == null ? void 0 : _h.username
        ],
        phone: ((_i = this.profile) == null ? void 0 : _i.phone) || ((_j = this.profile) == null ? void 0 : _j.mobile) || ((_k = this.userInfo) == null ? void 0 : _k.phone)
      }) || "家长";
    },
    greetText() {
      const hour = (/* @__PURE__ */ new Date()).getHours();
      if (hour < 12)
        return "上午好";
      if (hour < 18)
        return "下午好";
      return "晚上好";
    },
    /**
     * 头部统计数据
     * 用于显示在头部区域的统计信息
     * 修改提示：可以在这里添加更多统计项，如收藏数、优惠券数等
     */
    heroStats() {
      const stats = this.overview.appointmentStats || {};
      return [
        { key: "total", label: "预约总数", value: stats.total || 0 },
        { key: "completed", label: "已完成", value: stats.completed || 0 },
        { key: "unread", label: "未读消息", value: this.overview.unreadMessages || 0 }
      ];
    },
    /**
     * 预约状态快捷入口配置
     * 修改提示：
     *   - 添加新状态：在数组中添加新对象
     *   - 修改图标：修改 icon 字段（使用 iconfont 类名）
     *   - 修改名称：修改 name 字段
     *   - 修改跳转状态：修改 index 字段（对应 appointment/list 页面的 status 参数）
     */
    appointmentOrders() {
      return [
        {
          name: "待支付",
          icon: "icon-wallet_icon",
          index: "pending_payment"
        },
        {
          name: "待确认",
          icon: "icon-daishouhuo",
          index: "pending_confirm"
        },
        {
          name: "进行中",
          icon: "icon-pinglun",
          index: "in_progress"
        },
        {
          name: "已完成",
          icon: "icon-buoumaotubiao46",
          index: "completed"
        }
      ];
    }
  },
  /**
   * 页面加载时触发
   * 功能：初始化模拟数据开关
   */
  onLoad() {
    this.useMock = utils_mockData.useMockData() === true;
  },
  /**
   * 页面显示时触发
   * 功能：检查登录状态，如果已登录则初始化页面数据
   */
  onShow() {
    if (!this.hasValidParentSession()) {
      this.resetGuestState();
      return;
    }
    const cached = utils_badges.getBadges();
    this.badgeSystem = cached.system;
    this.badgeCoupon = cached.coupon;
    this.bindBadges();
    utils_badges.refreshBadges({ role: "parent", force: true }).catch(() => {
    });
    this.$nextTick(() => {
      setTimeout(() => {
        this.initPage();
        this.loadInviteCode();
      }, 50);
    });
    utils_trialConfirmReminder.checkPendingTrialConfirmReminder();
  },
  onUnload() {
    if (this._onBadges) {
      utils_badges.offBadges(this._onBadges);
      this._onBadges = null;
    }
  },
  onShareAppMessage() {
    const query = this.myInviteCode ? `?inviteCode=${this.myInviteCode}` : "";
    return {
      title: "优培信息通 · 家长个人中心",
      // 将分享落地页指向登录页，方便新用户注册，并携带邀请码
      path: `/pages/login/index${query}`
    };
  },
  onShareTimeline() {
    const query = this.myInviteCode ? `inviteCode=${this.myInviteCode}` : "";
    return {
      title: "优培信息通 · 家长个人中心",
      query
    };
  },
  methods: {
    bindBadges() {
      if (this._onBadges)
        return;
      this._onBadges = (snapshot) => {
        this.badgeSystem = Math.max(0, Number(snapshot.system) || 0);
        this.badgeCoupon = Math.max(0, Number(snapshot.coupon) || 0);
      };
      utils_badges.onBadges(this._onBadges);
    },
    async refreshData() {
      await this.initPage(true);
      await this.loadInviteCode();
    },
    onAppPushPayload() {
      if (!this.hasValidParentSession())
        return;
      this.loadOverview();
    },
    hasValidParentSession() {
      const token = common_vendor.index.getStorageSync("uni_id_token");
      const stored = common_vendor.index.getStorageSync("userInfo") || {};
      return !!(token && stored.uid && stored.role === "parent");
    },
    resetGuestState() {
      this.userInfo = {};
      this.profile = null;
      this.myInviteCode = "";
      this.boundInviteCode = "";
      this.inviteBound = false;
      this.overview = {
        appointmentStats: {
          total: 0,
          pending_payment: 0,
          pending_confirm: 0,
          confirmed: 0,
          in_progress: 0,
          completed: 0,
          cancelled: 0
        },
        orderStats: {
          pending_payment: 0,
          refund_processing: 0
        },
        unreadMessages: 0
      };
    },
    goLogin() {
      common_vendor.index.navigateTo({ url: "/pages/login/index" });
    },
    handleHeaderClick() {
      if (!this.isLoggedIn) {
        this.goLogin();
        return;
      }
      this.goToPage("/pages/common/register");
    },
    ensureLoginBeforeAction() {
      if (this.isLoggedIn)
        return true;
      common_vendor.index.showToast({ title: "请先登录后使用", icon: "none" });
      setTimeout(() => {
        this.goLogin();
      }, 300);
      return false;
    },
    /**
     * 初始化页面数据
     * @param {Boolean} fromPullDown - 是否来自下拉刷新
     * 功能：
     *   1. 加载用户资料
     *   2. 加载概览数据（预约统计、订单统计等）
     * 修改提示：可以在这里添加其他数据加载逻辑，如优惠券、积分等
     */
    async initPage(fromPullDown = false) {
      try {
        await Promise.all([this.loadUserProfile(), this.loadOverview()]);
      } catch (error) {
        common_vendor.index.__f__("error", "at pages/user/index.vue:462", "初始化家长个人中心失败:", error);
      } finally {
        if (fromPullDown) {
          common_vendor.index.stopPullDownRefresh();
        }
      }
    },
    /**
     * 加载当前用户的邀请码（用于分享）
     */
    applyInviteBind(data = {}) {
      const uid = this.userInfo && this.userInfo.uid || (common_vendor.index.getStorageSync("userInfo") || {}).uid;
      const bound = data.bound === true || !!data.bound_invite_code;
      if (data.bound_invite_code) {
        this.boundInviteCode = data.bound_invite_code;
      }
      if (bound) {
        this.inviteBound = true;
        if (uid && this.boundInviteCode) {
          common_vendor.index.setStorageSync(`bound_invite_code_${uid}`, this.boundInviteCode);
        }
      } else if (data.bound === false) {
        this.inviteBound = false;
        this.boundInviteCode = "";
      }
    },
    async loadInviteCode() {
      try {
        if (this.useMock) {
          this.myInviteCode = "DEMO88";
          this.boundInviteCode = "";
          this.inviteBound = false;
          return;
        }
        const uid = this.userInfo && this.userInfo.uid || (common_vendor.index.getStorageSync("userInfo") || {}).uid;
        const cached = uid ? common_vendor.index.getStorageSync(`bound_invite_code_${uid}`) : "";
        if (cached) {
          this.boundInviteCode = cached;
          this.inviteBound = true;
        }
        const inviteCenter = common_vendor.tr.importObject("invite-center", { customUI: true });
        const res = await inviteCenter.getMyInviteCode();
        if (res.code === 0 && res.data) {
          if (res.data.invite_code)
            this.myInviteCode = res.data.invite_code;
          this.applyInviteBind(res.data);
        }
      } catch (error) {
        common_vendor.index.__f__("error", "at pages/user/index.vue:509", "加载邀请码失败:", error);
      }
    },
    /**
     * 加载用户资料
     * 功能：
     *   1. 从本地存储获取用户基本信息
     *   2. 调用云函数获取最新用户资料
     *   3. 更新本地存储的用户信息
     * 修改提示：
     *   - 可以在这里添加用户资料的其他字段处理
     *   - 可以添加资料验证逻辑
     */
    async loadUserProfile() {
      var _a;
      try {
        if (this.useMock) {
          await new Promise((resolve) => setTimeout(resolve, 300));
          const stored2 = common_vendor.index.getStorageSync("userInfo");
          this.userInfo = stored2 || utils_mockData.mockUserInfo;
          this.profile = Object.assign({}, this.userInfo);
          return;
        }
        const stored = common_vendor.index.getStorageSync("userInfo") || {};
        this.userInfo = stored;
        if (!stored.uid) {
          common_vendor.index.showToast({ title: "请先登录", icon: "none" });
          return;
        }
        const userProfile = common_vendor.tr.importObject("user-profile", { customUI: true });
        const res = await userProfile.getUserProfile();
        if (res.code === 0 && res.data) {
          const info = res.data;
          this.profile = info;
          const realName = utils_displayName.pickRealName((_a = info.parent_info) == null ? void 0 : _a.real_name, info.nickname) || utils_displayName.pickRealName(stored.nickname);
          this.userInfo = {
            ...stored,
            nickname: realName,
            wx_nickname: info.wx_nickname || stored.wx_nickname || "",
            avatar: info.avatar || stored.avatar,
            role: info.role || stored.role || "parent",
            phone: info.phone || stored.phone || "",
            parent_info: info.parent_info || stored.parent_info || {}
          };
          utils_auth.setStoredUserInfo(this.userInfo);
          if (this.userInfo.role !== "parent") {
            common_vendor.index.showToast({ title: "当前账号非家长角色", icon: "none" });
          }
        }
      } catch (error) {
        common_vendor.index.__f__("error", "at pages/user/index.vue:559", "加载用户信息失败:", error);
      }
    },
    /**
     * 加载概览数据
     * 功能：获取预约统计、订单统计、未读消息数等数据
     * 修改提示：
     *   - 可以在这里添加其他统计数据的获取，如收藏数、优惠券数等
     *   - 可以修改云函数调用，使用不同的云函数获取数据
     */
    async loadOverview() {
      try {
        if (this.useMock) {
          await new Promise((resolve) => setTimeout(resolve, 200));
          this.overview = {
            appointmentStats: {
              total: 6,
              pending_payment: 1,
              pending_confirm: 1,
              confirmed: 2,
              in_progress: 1,
              completed: 1,
              cancelled: 0
            },
            orderStats: {
              pending_payment: 1,
              refund_processing: 0
            },
            unreadMessages: 2
          };
          return;
        }
        const appointmentQuery = common_vendor.tr.importObject("appointment-query", { customUI: true });
        const res = await appointmentQuery.getParentOverview();
        if (res.code === 0 && res.data) {
          const defaultOverview = JSON.parse(JSON.stringify(this.overview));
          this.overview = Object.assign({}, defaultOverview, res.data, {
            appointmentStats: Object.assign(
              {},
              defaultOverview.appointmentStats,
              res.data.appointmentStats || {}
            ),
            orderStats: Object.assign(
              {},
              defaultOverview.orderStats,
              res.data.orderStats || {}
            ),
            unreadMessages: res.data.unreadMessages || 0
          });
        }
      } catch (error) {
        common_vendor.index.__f__("error", "at pages/user/index.vue:610", "加载概览数据失败:", error);
      }
    },
    /**
     * 打开预约列表（带状态筛选）
     * @param {Object} item - 预约状态项（包含 index 字段）
     * 功能：跳转到预约列表页，并传递状态参数进行筛选
     */
    openAppointment(item) {
      if (!this.ensureLoginBeforeAction())
        return;
      if (item.index) {
        common_vendor.index.navigateTo({
          url: `/pages/appointment/list?status=${item.index}`
        });
      }
    },
    /**
     * 通用页面跳转方法
     * @param {String} url - 目标页面路径
     * 修改提示：可以在这里添加跳转前的验证逻辑，如登录检查、权限检查等
     */
    async sendOaTest() {
      if (!this.ensureLoginBeforeAction())
        return;
      if (this.oaTesting)
        return;
      this.oaTesting = true;
      common_vendor.index.showLoading({ title: "发送中", mask: true });
      try {
        const oa = common_vendor.tr.importObject("wx-oa-notify", { customUI: true });
        try {
          await oa.syncMyOaBind();
        } catch (e) {
        }
        const res = await oa.testSendToMe({ scene: "new_chat" });
        common_vendor.index.hideLoading();
        const detail = res && res.data;
        const errText = detail && (detail.errmsg || detail.reason) ? `
${detail.errcode || ""} ${detail.errmsg || detail.reason}` : "";
        common_vendor.index.showModal({
          title: res && res.code === 0 ? "已发送" : "未发送",
          content: (res && res.message || "发送失败") + errText,
          showCancel: false
        });
      } catch (e) {
        common_vendor.index.hideLoading();
        common_vendor.index.showModal({
          title: "未发送",
          content: e && (e.message || e.errMsg) || "发送失败",
          showCancel: false
        });
      } finally {
        this.oaTesting = false;
      }
    },
    goToPage(url) {
      if (!url)
        return;
      if (!this.ensureLoginBeforeAction())
        return;
      common_vendor.index.navigateTo({ url });
    },
    /**
     * 联系客服
     * 修改提示：
     *   - 修改客服信息：修改 content 中的联系方式
     *   - 可以改为跳转到客服聊天页面
     *   - 可以添加复制联系方式到剪贴板的功能
     */
    contactService() {
      const wechat = this.adminWechat;
      if (!wechat) {
        common_vendor.index.showToast({ title: "暂无客服微信", icon: "none" });
        return;
      }
      common_vendor.index.setClipboardData({
        data: wechat,
        success: () => {
          common_vendor.index.showToast({ title: "微信号已复制", icon: "success" });
        },
        fail: () => {
          common_vendor.index.showToast({ title: "复制失败", icon: "none" });
        }
      });
    },
    copyUserId() {
      const uid = this.userInfo && this.userInfo.uid;
      if (!uid) {
        common_vendor.index.showToast({ title: "暂无用户ID", icon: "none" });
        return;
      }
      common_vendor.index.setClipboardData({
        data: String(uid),
        success: () => {
          common_vendor.index.showToast({ title: "用户ID已复制", icon: "success" });
        },
        fail: () => {
          common_vendor.index.showToast({ title: "复制失败", icon: "none" });
        }
      });
    },
    /**
     * 复制 / 生成【自己的】邀请码
     * - 如果已有：直接复制
     * - 如果还没有：先调用云函数生成，再复制
     */
    async copyInviteCode() {
      if (!this.ensureLoginBeforeAction())
        return;
      try {
        if (!this.myInviteCode && !this.useMock) {
          const inviteCenter = common_vendor.tr.importObject("invite-center", { customUI: true });
          const res = await inviteCenter.getMyInviteCode();
          if (res.code === 0 && res.data && res.data.invite_code) {
            this.myInviteCode = res.data.invite_code;
            this.applyInviteBind(res.data);
          } else {
            common_vendor.index.showToast({ title: res.message || "生成邀请码失败", icon: "none" });
            return;
          }
        }
        const codeToCopy = this.myInviteCode || (this.useMock ? "DEMO88" : "");
        if (!codeToCopy) {
          common_vendor.index.showToast({ title: "邀请码生成中，请稍后再试", icon: "none" });
          return;
        }
        common_vendor.index.setClipboardData({
          data: codeToCopy,
          success: () => {
            common_vendor.index.showToast({ title: "邀请码已复制", icon: "success" });
          }
        });
      } catch (error) {
        common_vendor.index.__f__("error", "at pages/user/index.vue:738", "生成或复制邀请码失败:", error);
        common_vendor.index.showToast({ title: "生成邀请码失败，请稍后重试", icon: "none" });
      }
    },
    /**
     * 手动填写好友的邀请码
     * - 后端已限制：每个账号只能绑定一次邀请人（acceptInvite 内部判断 inviter_uid）
     */
    async openInviteInput() {
      if (!this.ensureLoginBeforeAction())
        return;
      if (this.useMock) {
        common_vendor.index.showToast({ title: "演示模式下不支持填写邀请码", icon: "none" });
        return;
      }
      if (this.inviteBound || this.boundInviteCode) {
        common_vendor.index.showModal({
          title: "已填写邀请码",
          content: this.boundInviteCode ? `您已填写邀请码：${this.boundInviteCode}` : "您已填写过邀请码，不能再次填写",
          showCancel: false,
          confirmText: "知道了"
        });
        return;
      }
      try {
        const modalRes = await new Promise((resolve) => {
          common_vendor.index.showModal({
            title: "填写好友邀请码",
            editable: true,
            placeholderText: "请输入 6 位邀请码（不区分大小写）",
            cancelText: "取消",
            confirmText: "确定",
            success: resolve
          });
        });
        if (!modalRes.confirm)
          return;
        const raw = (modalRes.content || "").trim();
        if (!raw) {
          common_vendor.index.showToast({ title: "请输入邀请码", icon: "none" });
          return;
        }
        const inviteCode = raw.toUpperCase();
        if (inviteCode.length < 4 || inviteCode.length > 10) {
          common_vendor.index.showToast({ title: "邀请码格式不正确", icon: "none" });
          return;
        }
        common_vendor.index.__f__("log", "at pages/user/index.vue:785", "[user-index] 开始绑定邀请码:", {
          inviteCode,
          userInfo: common_vendor.index.getStorageSync("userInfo") || {}
        });
        const inviteCenter = common_vendor.tr.importObject("invite-center", { customUI: true });
        const res = await inviteCenter.acceptInvite({ invite_code: inviteCode });
        common_vendor.index.__f__("log", "at pages/user/index.vue:793", "[user-index] 绑定邀请码返回结果:", res);
        if (res.code === 0) {
          this.applyInviteBind({
            bound: true,
            bound_invite_code: res.data && res.data.bound_invite_code || inviteCode
          });
          if (Number(res.data && res.data.issued_count || 0) > 0) {
            utils_coupons.invalidateCouponCache();
          }
          common_vendor.index.showToast({ title: res.message || "邀请码填写成功", icon: "success" });
        } else {
          common_vendor.index.showToast({ title: res.message || "邀请码无效", icon: "none", duration: 3e3 });
        }
      } catch (error) {
        common_vendor.index.__f__("error", "at pages/user/index.vue:809", "填写邀请码失败:", error);
        common_vendor.index.showToast({ title: error.message || "填写邀请码失败", icon: "none" });
      }
    },
    /**
     * 处理退出登录
     * 功能：
     *   1. 显示确认弹窗
     *   2. 清除本地存储的认证信息
     *   3. 跳转到登录页
     * 修改提示：可以在这里添加退出前的其他逻辑，如清除缓存、发送统计等
     */
    handleLogout() {
      common_vendor.index.showModal({
        title: "提示",
        content: "确定要退出登录吗？",
        success: (res) => {
          if (res.confirm) {
            utils_auth.clearStoredAuth();
            common_vendor.index.reLaunch({
              url: "/pages/login/index"
            });
          }
        }
      });
    },
    async handleDeleteAccount() {
      common_vendor.index.showModal({
        title: "注销账号",
        content: "注销后将删除您的账号、优惠券与站内消息，并抹除联系方式且不可恢复；历史预约、试课与评价记录会保留（对老师仍可见，仅显示「已注销」）。注销后可用同一微信重新注册并选择角色。确定要注销吗？",
        confirmText: "确定注销",
        cancelText: "取消",
        confirmColor: "#ff9500",
        success: async (res) => {
          if (res.confirm) {
            try {
              const userLogin = common_vendor.tr.importObject("user-login", { customUI: true });
              const result = await userLogin.deleteAccount();
              if (result.code === 0) {
                common_vendor.index.showToast({
                  title: "账号已注销",
                  icon: "success"
                });
                utils_auth.clearStoredAuth();
                setTimeout(() => {
                  common_vendor.index.reLaunch({ url: "/pages/login/index" });
                }, 1500);
              } else {
                common_vendor.index.showToast({
                  title: result.message || "注销失败",
                  icon: "none"
                });
              }
            } catch (error) {
              common_vendor.index.__f__("error", "at pages/user/index.vue:866", "注销账号失败:", error);
              common_vendor.index.showToast({
                title: "注销失败，请重试",
                icon: "none"
              });
            }
          }
        }
      });
    }
  }
};
if (!Array) {
  const _component_ParentTabBar = common_vendor.resolveComponent("ParentTabBar");
  _component_ParentTabBar();
}
function _sfc_render(_ctx, _cache, $props, $setup, $data, $options) {
  return common_vendor.e({
    a: common_vendor.t($options.greetText),
    b: $options.displayAvatar,
    c: common_vendor.o((...args) => $options.handleHeaderClick && $options.handleHeaderClick(...args)),
    d: common_vendor.t($options.displayName),
    e: common_vendor.t($options.isLoggedIn ? "资料可随时修改" : "登录后可完善资料"),
    f: common_vendor.o((...args) => $options.handleHeaderClick && $options.handleHeaderClick(...args)),
    g: $options.isLoggedIn
  }, $options.isLoggedIn ? {
    h: common_vendor.o(($event) => $options.goToPage("/pages/common/register"))
  } : {
    i: common_vendor.o((...args) => $options.goLogin && $options.goLogin(...args))
  }, {
    j: $options.isLoggedIn && $data.userInfo.uid
  }, $options.isLoggedIn && $data.userInfo.uid ? {
    k: common_vendor.t($data.userInfo.uid),
    l: common_vendor.o((...args) => $options.copyUserId && $options.copyUserId(...args))
  } : {}, {
    m: !$options.isLoggedIn
  }, !$options.isLoggedIn ? {
    n: common_vendor.o((...args) => $options.goLogin && $options.goLogin(...args))
  } : {}, {
    o: $options.isLoggedIn
  }, $options.isLoggedIn ? common_vendor.e({
    p: common_vendor.o(($event) => $options.goToPage("/pages/appointment/list")),
    q: common_vendor.f($options.appointmentOrders, (item, index, i0) => {
      return {
        a: common_vendor.t($data.overview.appointmentStats[item.index] || 0),
        b: common_vendor.t(item.name),
        c: index,
        d: common_vendor.o(($event) => $options.openAppointment(item), index)
      };
    }),
    r: common_vendor.o(($event) => $options.goToPage("/pages/order/list")),
    s: $data.recruitmentIcon,
    t: common_vendor.o(($event) => $options.goToPage("/pages/recruitment/list")),
    v: common_vendor.o(($event) => $options.goToPage("/pages-biz/user/collection")),
    w: $data.badgeCoupon > 0
  }, $data.badgeCoupon > 0 ? {} : {}, {
    x: common_vendor.o(($event) => $options.goToPage("/pages/coupon/list")),
    y: common_vendor.o(($event) => $options.goToPage("/pages-biz/user/profile")),
    z: common_vendor.o(($event) => $options.goToPage("/pages/common/register")),
    A: $data.inviteIcon,
    B: common_vendor.t($data.myInviteCode || "--"),
    C: common_vendor.o((...args) => $options.copyInviteCode && $options.copyInviteCode(...args)),
    D: $data.inviteIcon,
    E: $data.inviteBound || $data.boundInviteCode
  }, $data.inviteBound || $data.boundInviteCode ? {
    F: common_vendor.t($data.boundInviteCode ? "已填写 " + $data.boundInviteCode : "已填写")
  } : {}, {
    G: common_vendor.o((...args) => $options.openInviteInput && $options.openInviteInput(...args)),
    H: common_vendor.o(($event) => $options.goToPage("/pages/common/follow-oa")),
    I: common_vendor.t($data.oaTesting ? "发送中" : "发送"),
    J: common_vendor.o((...args) => $options.sendOaTest && $options.sendOaTest(...args)),
    K: $data.badgeSystem > 0
  }, $data.badgeSystem > 0 ? {
    L: common_vendor.t($data.badgeSystem > 99 ? "99+" : $data.badgeSystem)
  } : {}, {
    M: common_vendor.o(($event) => $options.goToPage("/pages-biz/user/messages")),
    N: common_vendor.t($data.adminWechat),
    O: common_vendor.o((...args) => $options.contactService && $options.contactService(...args)),
    P: common_vendor.o((...args) => $options.handleLogout && $options.handleLogout(...args)),
    Q: common_vendor.o((...args) => $options.handleDeleteAccount && $options.handleDeleteAccount(...args))
  }) : {}, {
    R: common_vendor.p({
      current: "user"
    })
  });
}
const MiniProgramPage = /* @__PURE__ */ common_vendor._export_sfc(_sfc_main, [["render", _sfc_render], ["__scopeId", "data-v-79e6a490"]]);
_sfc_main.__runtimeHooks = 6;
wx.createPage(MiniProgramPage);
//# sourceMappingURL=../../../.sourcemap/mp-weixin/pages/user/index.js.map

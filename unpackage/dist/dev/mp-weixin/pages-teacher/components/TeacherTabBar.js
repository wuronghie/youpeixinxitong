"use strict";
const common_vendor = require("../../common/vendor.js");
const utils_imageConfig = require("../../utils/imageConfig.js");
const utils_badges = require("../../utils/badges.js");
const _sfc_main = {
  name: "TeacherTabBar",
  props: {
    current: {
      type: String,
      default: ""
    }
  },
  data() {
    return {
      navItems: [
        {
          key: "dashboard",
          label: "工作台",
          icon: utils_imageConfig.getIconUrl("dashboard.png"),
          activeIcon: utils_imageConfig.getIconUrl("dashboard-active.png"),
          path: "/pages-teacher/index/index"
        },
        {
          key: "appointment",
          label: "预约",
          icon: utils_imageConfig.getIconUrl("calendar.png"),
          activeIcon: utils_imageConfig.getIconUrl("calendar-active.png"),
          path: "/pages-teacher/appointment/list"
        },
        {
          key: "recruitment",
          label: "招募",
          icon: utils_imageConfig.getRecruitmentIconUrl(),
          activeIcon: utils_imageConfig.getRecruitmentIconUrl(),
          path: "/pages-teacher/recruitment/list",
          center: true
        },
        {
          key: "chat",
          label: "消息",
          icon: utils_imageConfig.getIconUrl("chat.png"),
          activeIcon: utils_imageConfig.getIconUrl("chat-active.png"),
          path: "/pages-teacher/chat/list"
        },
        {
          key: "user",
          label: "我的",
          icon: utils_imageConfig.getIconUrl("user.png"),
          activeIcon: utils_imageConfig.getIconUrl("user-active.png"),
          path: "/pages-teacher/user/index"
        }
      ],
      unreadChatCount: 0,
      unreadSystemCount: 0,
      unreadCouponCount: 0
    };
  },
  computed: {
    unreadBadgeText() {
      const n = Number(this.unreadChatCount || 0);
      if (n <= 0)
        return "";
      return n > 99 ? "99+" : String(n);
    },
    mineHasNew() {
      return Number(this.unreadSystemCount || 0) + Number(this.unreadCouponCount || 0) > 0;
    }
  },
  mounted() {
    const cached = utils_badges.getBadges();
    this.unreadChatCount = cached.chat;
    this.unreadSystemCount = cached.system;
    this.unreadCouponCount = cached.coupon;
    this.bindBadges();
    utils_badges.refreshBadges({ role: "teacher", force: true });
  },
  beforeUnmount() {
    this.unbindBadges();
  },
  methods: {
    bindBadges() {
      if (this._onBadges)
        return;
      this._onBadges = (snapshot) => {
        this.unreadChatCount = Math.max(0, Number(snapshot.chat) || 0);
        this.unreadSystemCount = Math.max(0, Number(snapshot.system) || 0);
        this.unreadCouponCount = Math.max(0, Number(snapshot.coupon) || 0);
      };
      utils_badges.onBadges(this._onBadges);
    },
    unbindBadges() {
      if (this._onBadges) {
        utils_badges.offBadges(this._onBadges);
        this._onBadges = null;
      }
    },
    handleClick(item) {
      if (item.key === this.current) {
        return;
      }
      const pages = getCurrentPages();
      const currentPage = pages[pages.length - 1];
      const currentPath = "/" + currentPage.route;
      if (currentPath === item.path) {
        return;
      }
      setTimeout(() => {
        common_vendor.index.redirectTo({
          url: item.path,
          fail: (err) => {
            common_vendor.index.__f__("warn", "at pages-teacher/components/TeacherTabBar.vue:168", "redirectTo 失败，尝试使用 navigateTo:", err);
            common_vendor.index.navigateTo({
              url: item.path,
              fail: (navErr) => {
                common_vendor.index.__f__("error", "at pages-teacher/components/TeacherTabBar.vue:173", "页面导航失败:", navErr);
              }
            });
          }
        });
      }, 10);
    }
  }
};
function _sfc_render(_ctx, _cache, $props, $setup, $data, $options) {
  return {
    a: common_vendor.f($data.navItems, (item, k0, i0) => {
      return common_vendor.e({
        a: item.center
      }, item.center ? {
        b: item.key === $props.current ? item.activeIcon : item.icon,
        c: common_vendor.t(item.label)
      } : common_vendor.e({
        d: item.key === $props.current ? item.activeIcon : item.icon,
        e: item.key === "chat" && $data.unreadChatCount > 0
      }, item.key === "chat" && $data.unreadChatCount > 0 ? {
        f: common_vendor.t($options.unreadBadgeText),
        g: $data.unreadChatCount > 9 ? 1 : ""
      } : item.key === "user" && $options.mineHasNew ? {} : {}, {
        h: item.key === "user" && $options.mineHasNew,
        i: common_vendor.t(item.label)
      }), {
        j: item.key,
        k: item.key === $props.current ? 1 : "",
        l: item.center ? 1 : "",
        m: common_vendor.o(($event) => $options.handleClick(item), item.key)
      });
    })
  };
}
const Component = /* @__PURE__ */ common_vendor._export_sfc(_sfc_main, [["render", _sfc_render], ["__scopeId", "data-v-8e1b9d64"]]);
wx.createComponent(Component);
//# sourceMappingURL=../../../.sourcemap/mp-weixin/pages-teacher/components/TeacherTabBar.js.map

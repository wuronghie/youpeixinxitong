"use strict";
const common_vendor = require("../../common/vendor.js");
const utils_auth = require("../../utils/auth.js");
const utils_coupons = require("../../utils/coupons.js");
const utils_pendingInvite = require("../../utils/pendingInvite.js");
const utils_badges = require("../../utils/badges.js");
const _sfc_main = {
  name: "TeacherCoupons",
  data() {
    return {
      coupons: [],
      loading: false,
      refresherTriggered: false,
      waitingIssue: false,
      _loadSeq: 0
    };
  },
  onShow() {
    if (!utils_auth.ensureLoggedIn("teacher")) {
      return;
    }
    const cached = utils_coupons.getCachedAvailableCoupons("teacher");
    if (cached.length) {
      this.coupons = cached;
    }
    utils_badges.markBadgesSeen("coupon");
    this.waitingIssue = !!utils_coupons.getPendingIssuedCoupons();
    utils_pendingInvite.consumePendingInviteCode().catch(() => 0).then(() => this.loadCoupons());
  },
  methods: {
    async onPullDownRefresh() {
      this.refresherTriggered = true;
      await this.loadCoupons();
      this.refresherTriggered = false;
      common_vendor.index.stopPullDownRefresh();
    },
    async loadCoupons() {
      const seq = ++this._loadSeq;
      this.loading = true;
      try {
        const { list, message, waiting, issued } = await utils_coupons.fetchAvailableCoupons("teacher");
        if (seq !== this._loadSeq)
          return;
        this.coupons = list;
        this.waitingIssue = waiting && list.length === 0;
        if (issued > 0) {
          common_vendor.index.showToast({ title: `已到账 ${issued} 张优惠券`, icon: "none" });
        } else if (!list.length && message) {
          common_vendor.index.showToast({ title: message, icon: "none" });
        }
      } catch (err) {
        common_vendor.index.__f__("error", "at pages-teacher/coupon/list.vue:86", "加载教师优惠券失败:", err);
        if (seq !== this._loadSeq)
          return;
        this.coupons = [];
        common_vendor.index.showToast({ title: "加载优惠券失败", icon: "none" });
      } finally {
        if (seq === this._loadSeq) {
          this.loading = false;
          utils_badges.markBadgesSeen("coupon");
        }
      }
    },
    formatAmount(n) {
      const v = Number(n || 0);
      return v.toFixed(2);
    },
    formatDiscount(d) {
      const v = Number(d || 0);
      if (!v)
        return "折扣券";
      return `${(v * 10).toFixed(1)} 折`;
    },
    formatDate(ts) {
      if (!ts)
        return "--";
      try {
        const date = new Date(ts);
        const y = date.getFullYear();
        const m = String(date.getMonth() + 1).padStart(2, "0");
        const d = String(date.getDate()).padStart(2, "0");
        return `${y}-${m}-${d}`;
      } catch (e) {
        return "--";
      }
    },
    defaultDesc(item) {
      if (item.type === "amount") {
        return `支付信息费立减¥${this.formatAmount(item.amount)}`;
      }
      if (item.type === "discount") {
        return `支付信息费享受${this.formatDiscount(item.discount)}`;
      }
      return "支付信息费可用";
    }
  }
};
function _sfc_render(_ctx, _cache, $props, $setup, $data, $options) {
  return common_vendor.e({
    a: !$data.loading && $data.coupons.length === 0
  }, !$data.loading && $data.coupons.length === 0 ? {
    b: common_vendor.t($data.waitingIssue ? "优惠券正在到账" : "暂无可用优惠券"),
    c: common_vendor.t($data.waitingIssue ? "请稍候或下拉刷新" : "平台活动或后台发放后，会展示在这里")
  } : {}, {
    d: common_vendor.f($data.coupons, (item, k0, i0) => {
      return common_vendor.e({
        a: item.type === "amount"
      }, item.type === "amount" ? {
        b: common_vendor.t($options.formatAmount(item.amount))
      } : {
        c: common_vendor.t($options.formatDiscount(item.discount))
      }, {
        d: common_vendor.t(item.type === "amount" ? "满减" : "折扣"),
        e: common_vendor.t(item.name || "优惠券"),
        f: common_vendor.t(item.min_spend && item.min_spend > 0 ? `满 ¥${$options.formatAmount(item.min_spend)} 可用` : "无门槛"),
        g: common_vendor.t(item.description || $options.defaultDesc(item)),
        h: common_vendor.t($options.formatDate(item.valid_to)),
        i: item._id
      });
    }),
    e: common_vendor.o((...args) => $options.onPullDownRefresh && $options.onPullDownRefresh(...args)),
    f: $data.refresherTriggered
  });
}
const MiniProgramPage = /* @__PURE__ */ common_vendor._export_sfc(_sfc_main, [["render", _sfc_render], ["__scopeId", "data-v-85f1aec4"]]);
wx.createPage(MiniProgramPage);
//# sourceMappingURL=../../../.sourcemap/mp-weixin/pages-teacher/coupon/list.js.map

"use strict";
const common_vendor = require("../common/vendor.js");
const _sfc_main = {
  __name: "TrialSettlementCard",
  props: {
    settlement: { type: Object, default: null },
    // 当前登录角色：parent 只看自己的实付与退款，teacher 只看课酬与信息费
    role: { type: String, default: "parent" }
  },
  setup(__props) {
    const props = __props;
    const money = (v) => Number(v || 0).toFixed(2);
    const visible = common_vendor.computed(() => {
      const s = props.settlement;
      return !!(s && s.is_trial && s.trial_result);
    });
    const isFail = common_vendor.computed(() => props.settlement && props.settlement.trial_result === "fail");
    const resultText = common_vendor.computed(() => isFail.value ? "试课不满意" : "试课成功");
    const rows = common_vendor.computed(() => {
      const s = props.settlement;
      if (!s)
        return [];
      const list = [];
      if (props.role === "teacher") {
        list.push({ key: "original", label: "试课原价", value: `¥${money(s.original_amount)}` });
        list.push({
          key: "income",
          label: isFail.value ? "我的课酬（70%）" : "我的课酬（100%）",
          value: `¥${money(s.teacher_income)}`,
          tone: "settle-value--income"
        });
        if (isFail.value) {
          list.push({
            key: "info_fee",
            label: "退回我的信息费",
            value: s.info_fee_refunded ? `¥${money(s.info_fee_refund_amount)}` : s.info_fee_amount > 0 ? "待平台退回" : "无信息费记录",
            tone: s.info_fee_refunded ? "settle-value--income" : "settle-value--warn"
          });
          if (s.info_fee_discount_amount > 0) {
            list.push({
              key: "info_coupon",
              label: "信息费优惠券",
              value: s.info_fee_coupon_returned ? "已返还" : "待返还",
              tone: s.info_fee_coupon_returned ? "settle-value--income" : "settle-value--warn"
            });
          }
          list.push({
            key: "chat",
            label: "与家长聊天权限",
            value: s.chat_closed ? "已关闭" : "保留（信息费待退）"
          });
        } else {
          list.push({ key: "info_fee", label: "信息费", value: "归平台收取" });
        }
        if (s.teacher_pay_status === "failed") {
          list.push({
            key: "pay",
            label: "课酬打款",
            value: s.teacher_pay_fail_reason || "打款失败，待平台处理",
            tone: "settle-value--warn"
          });
        } else if (s.teacher_pay_status === "wait_confirm") {
          list.push({ key: "pay", label: "课酬打款", value: "待您在微信确认收款" });
        }
        return list;
      }
      list.push({ key: "original", label: "试课原价", value: `¥${money(s.original_amount)}` });
      if (s.discount_amount > 0) {
        list.push({ key: "discount", label: "优惠券抵扣", value: `-¥${money(s.discount_amount)}` });
      }
      list.push({ key: "paid", label: "实付金额", value: `¥${money(s.parent_paid_amount)}` });
      list.push({ key: "teacher", label: "教师课酬", value: `¥${money(s.teacher_income)}` });
      if (isFail.value) {
        list.push({
          key: "refund",
          label: s.parent_refund_done ? "已退回我的金额" : "应退回我的金额",
          value: s.parent_refund_done ? `¥${money(s.parent_refund_amount)}` : `¥${money(s.parent_refund_amount)}（处理中）`,
          tone: s.parent_refund_done ? "settle-value--income" : "settle-value--warn"
        });
        if (s.discount_amount > 0) {
          list.push({
            key: "coupon",
            label: "优惠券",
            value: s.parent_coupon_returned ? "已返还" : "待返还",
            tone: s.parent_coupon_returned ? "settle-value--income" : "settle-value--warn"
          });
        }
      }
      return list;
    });
    return (_ctx, _cache) => {
      return common_vendor.e({
        a: visible.value
      }, visible.value ? common_vendor.e({
        b: common_vendor.t(resultText.value),
        c: common_vendor.n(isFail.value ? "is-fail" : "is-ok"),
        d: common_vendor.f(rows.value, (row, k0, i0) => {
          return {
            a: common_vendor.t(row.label),
            b: common_vendor.t(row.value),
            c: common_vendor.n(row.tone),
            d: row.key
          };
        }),
        e: isFail.value && __props.role === "teacher"
      }, isFail.value && __props.role === "teacher" ? {} : isFail.value ? {} : {}, {
        f: isFail.value
      }) : {});
    };
  }
};
const Component = /* @__PURE__ */ common_vendor._export_sfc(_sfc_main, [["__scopeId", "data-v-da379ecc"]]);
wx.createComponent(Component);
//# sourceMappingURL=../../.sourcemap/mp-weixin/components/TrialSettlementCard.js.map

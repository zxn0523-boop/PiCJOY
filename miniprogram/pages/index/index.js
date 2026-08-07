const { testCloudConnection, usePublicApi } = require("../../utils/api");
const { CLOUD_HOSTING_ENV, CLOUD_SERVICE, CLOUD_PUBLIC_BASE } = require("../../config");
const {
  getTestIdentity,
  normalizeTesterCode,
  setTesterCode,
  trackEvent,
} = require("../../utils/telemetry");

function apiModeHint() {
  if (usePublicApi()) {
    return `开发者工具 · 公网: ${CLOUD_PUBLIC_BASE}`;
  }
  try {
    const platform = wx.getSystemInfoSync().platform;
    if (platform !== "devtools") {
      return `真机 · callContainer (${CLOUD_HOSTING_ENV} / ${CLOUD_SERVICE})`;
    }
  } catch {
    /* ignore */
  }
  return `callContainer (${CLOUD_HOSTING_ENV} / ${CLOUD_SERVICE})`;
}

Page({
  data: {
    testing: false,
    testResult: apiModeHint(),
    testingSetupOpen: false,
    testerCodeInput: "",
  },

  onShow() {
    this._historyNavigating = false;
    this._homeTouchStart = null;
    this.setData({ testResult: apiModeHint() });
    const identity = getTestIdentity();
    this.setData({ testingSetupOpen: !identity });
    if (identity) {
      trackEvent("page_view", { mode: "home", properties: { page: "index" } });
    }
  },

  onTesterCodeInput(event) {
    this.setData({ testerCodeInput: event.detail.value });
  },

  confirmTesterCode() {
    const code = normalizeTesterCode(this.data.testerCodeInput);
    if (!code) {
      wx.showToast({ title: "请输入如 T01 的测试编号", icon: "none" });
      return;
    }
    try {
      setTesterCode(code);
      this.setData({ testingSetupOpen: false, testerCodeInput: code });
      trackEvent("page_view", { mode: "home", properties: { page: "index" } });
    } catch (err) {
      wx.showToast({ title: err.message || "测试编号保存失败", icon: "none" });
    }
  },

  goRender() {
    if (this._historyNavigating) return;
    wx.navigateTo({ url: "/pages/render/render" });
  },

  goFacade() {
    if (this._historyNavigating) return;
    wx.navigateTo({ url: "/pages/facade/facade" });
  },

  goHistory() {
    if (this._historyNavigating) return;
    this._historyNavigating = true;
    wx.navigateTo({
      url: "/pages/history/history",
      fail: () => {
        this._historyNavigating = false;
      },
    });
  },

  onHomeTouchStart(event) {
    if (this.data.testingSetupOpen) {
      this._homeTouchStart = null;
      return;
    }
    const touch = event.touches && event.touches[0];
    this._homeTouchStart = touch
      ? { x: touch.clientX, y: touch.clientY }
      : null;
  },

  onHomeTouchEnd(event) {
    if (this.data.testingSetupOpen) {
      this._homeTouchStart = null;
      return;
    }
    const start = this._homeTouchStart;
    const touch = event.changedTouches && event.changedTouches[0];
    this._homeTouchStart = null;
    if (!start || !touch) return;

    const deltaX = touch.clientX - start.x;
    const deltaY = touch.clientY - start.y;
    const isLeftSwipe = deltaX <= -60
      && Math.abs(deltaX) > Math.abs(deltaY) * 1.2;

    if (isLeftSwipe) this.goHistory();
  },

  onHomeTouchCancel() {
    this._homeTouchStart = null;
  },

  async testApi() {
    this.setData({ testing: true, testResult: "连接中…" });
    try {
      const body = await testCloudConnection();
      this.setData({
        testResult: `成功: cloud=${body.cloud}, tcb=${body.tcb_env || "-"}`,
      });
      wx.showToast({ title: "连接成功", icon: "success" });
    } catch (err) {
      const msg = err.errMsg || err.message || "失败";
      this.setData({ testResult: `失败: ${msg}` });
      wx.showToast({ title: "连接失败", icon: "none" });
    } finally {
      this.setData({ testing: false });
    }
  },
});

const { testCloudConnection, usePublicApi } = require("../../utils/api");
const { CLOUD_HOSTING_ENV, CLOUD_SERVICE, CLOUD_PUBLIC_BASE } = require("../../config");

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
  },

  onShow() {
    this.setData({ testResult: apiModeHint() });
  },

  goRender() {
    wx.navigateTo({ url: "/pages/render/render" });
  },

  goFacade() {
    wx.navigateTo({ url: "/pages/facade/facade" });
  },

  goHistory() {
    wx.navigateTo({ url: "/pages/history/history" });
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

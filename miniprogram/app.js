const { CLOUD_STORAGE_ENV } = require("./config");
const { flushEvents } = require("./utils/telemetry");

App({
  onLaunch() {
    if (!wx.cloud) {
      console.error("请使用 2.2.3 或以上基础库");
      return;
    }
    wx.cloud.init({
      env: CLOUD_STORAGE_ENV,
      traceUser: true,
    });
    setTimeout(() => flushEvents(), 1200);
  },

  onShow() {
    setTimeout(() => flushEvents(), 500);
  },
});

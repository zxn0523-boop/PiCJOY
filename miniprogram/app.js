const { CLOUD_STORAGE_ENV } = require("./config");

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
  },
});

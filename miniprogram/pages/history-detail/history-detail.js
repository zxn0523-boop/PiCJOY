const { getHistory, removeHistory } = require("../../utils/history");
const { saveImageToAlbum } = require("../../utils/save-image");
const { trackEvent } = require("../../utils/telemetry");

Page({
  data: {
    item: null,
    saving: false,
  },

  onLoad(options) {
    const item = getHistory(options.id);
    if (!item) {
      wx.showToast({ title: "记录不存在", icon: "none" });
      setTimeout(() => wx.navigateBack(), 800);
      return;
    }
    this.setData({ item });
    trackEvent("page_view", {
      mode: "history",
      taskId: item.id,
      rootTaskId: item.root_task_id || item.id,
      properties: { page: "history-detail", revision_no: item.revision_no || 0 },
    });
  },

  preview() {
    if (!this.data.item?.image_url) return;
    wx.previewImage({ urls: [this.data.item.image_url] });
  },

  async saveImage() {
    const { image_url, cloud_file_id, id } = this.data.item || {};
    if (!image_url && !cloud_file_id) return;
    this.setData({ saving: true });
    try {
      await saveImageToAlbum({
        url: image_url,
        cloudFileId: cloud_file_id || undefined,
        taskId: id || undefined,
      });
      trackEvent("image_save_succeeded", {
        mode: this.data.item.mode,
        taskId: id,
        rootTaskId: this.data.item.root_task_id || id,
        properties: { revision_no: this.data.item.revision_no || 0 },
      });
      wx.showToast({ title: "已保存", icon: "success" });
    } catch (err) {
      trackEvent("image_save_failed", {
        mode: this.data.item.mode,
        taskId: id,
        rootTaskId: this.data.item.root_task_id || id,
        properties: {
          revision_no: this.data.item.revision_no || 0,
          error_stage: "save",
          error_summary: err.message || "保存失败",
        },
      });
      wx.showToast({ title: err.message || "保存失败", icon: "none" });
    } finally {
      this.setData({ saving: false });
    }
  },

  remove() {
    wx.showModal({
      title: "删除记录",
      content: "确定删除这条历史？",
      success: (res) => {
        if (res.confirm) {
          removeHistory(this.data.item.id);
          wx.navigateBack();
        }
      },
    });
  },
});

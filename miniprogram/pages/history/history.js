const { listHistory, clearHistory } = require("../../utils/history");

Page({
  data: {
    items: [],
  },

  onShow() {
    this.loadList();
  },

  loadList() {
    this.setData({ items: listHistory() });
  },

  openDetail(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: `/pages/history-detail/history-detail?id=${id}` });
  },

  clearAll() {
    wx.showModal({
      title: "清空历史",
      content: "确定删除全部生成记录？",
      success: (res) => {
        if (res.confirm) {
          clearHistory();
          this.loadList();
          wx.showToast({ title: "已清空", icon: "success" });
        }
      },
    });
  },
});

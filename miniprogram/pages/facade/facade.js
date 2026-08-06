const { uploadCloud, createCloudTask, pollTask, resolveImageAsset } = require("../../utils/api");
const { saveImageToAlbum } = require("../../utils/save-image");
const { WAN_MODELS, defaultModelIndex } = require("../../utils/wan-options");
const { addFromTask, addFailed } = require("../../utils/history");
const { createTaskProgress } = require("../../utils/progress");
const {
  REFINEMENT_CATEGORIES,
  refineCurrentResult,
} = require("../../utils/refinement");

Page({
  data: {
    suPath: "",
    suPreview: "",
    facadePath: "",
    facadePreview: "",
    wanModels: WAN_MODELS.map((m) => m.label),
    wanModelIds: WAN_MODELS.map((m) => m.id),
    modelIndex: defaultModelIndex,
    sizes: ["1K", "2K"],
    sizeIndex: 1,
    loading: false,
    saving: false,
    statusText: "",
    progress: 0,
    etaText: "",
    elapsedText: "",
    resultUrl: "",
    resultCloudFileId: "",
    resultTaskId: "",
    revisionNo: 0,
    refinementOpen: false,
    refinementCategories: REFINEMENT_CATEGORIES,
    refinementCategory: "",
    refinementFeedback: "",
  },

  onUnload() {
    if (this._progress) this._progress.stop();
  },

  pickSu() {
    wx.chooseMedia({
      count: 1,
      mediaType: ["image"],
      success: (res) => {
        const path = res.tempFiles[0].tempFilePath;
        this.setData({ suPath: path, suPreview: path });
      },
    });
  },

  pickFacade() {
    wx.chooseMedia({
      count: 1,
      mediaType: ["image"],
      success: (res) => {
        const path = res.tempFiles[0].tempFilePath;
        this.setData({ facadePath: path, facadePreview: path });
      },
    });
  },

  clearSu() {
    this.setData({ suPath: "", suPreview: "" });
  },

  clearFacade() {
    this.setData({ facadePath: "", facadePreview: "" });
  },

  onModelChange(e) {
    this.setData({ modelIndex: Number(e.detail.value) });
  },

  onSizeChange(e) {
    this.setData({ sizeIndex: Number(e.detail.value) });
  },

  async submit() {
    if (!this.data.suPath || !this.data.facadePath) {
      wx.showToast({ title: "请上传 SU 与立面参考图", icon: "none" });
      return;
    }

    this.setData({
      loading: true,
      resultUrl: "",
      revisionNo: 0,
      refinementOpen: false,
      refinementCategory: "",
      refinementFeedback: "",
    });
    this._progress = createTaskProgress(this);
    this._progress.start();

    const wan_target = this.data.wanModelIds[this.data.modelIndex];
    const wan_size = this.data.sizes[this.data.sizeIndex];
    let taskId = null;

    try {
      this._progress.setPhase("upload");
      const su = await uploadCloud(this.data.suPath, "uploads/su");
      const facade = await uploadCloud(this.data.facadePath, "uploads/facade");
      if (!su.tempUrl || !facade.tempUrl) {
        throw new Error("获取图片临时链接失败");
      }

      this._progress.setPhase("create");
      const { task_id } = await createCloudTask({
        mode: "facade-transfer",
        wan_target,
        wan_size,
        su_file_url: su.tempUrl,
        su_file_id: su.fileID,
        facade_file_url: facade.tempUrl,
        facade_file_id: facade.fileID,
      });
      taskId = task_id;

      const task = await pollTask(task_id, {
        onProgress: (body) => {
          const key = body.status || body.phase;
          if (key && key !== "done" && key !== "failed") {
            this._progress.setPhase(key);
          }
        },
      });
      const asset = await resolveImageAsset(task);
      if (!asset.url && !asset.cloudFileId) {
        throw new Error("未返回成图 URL");
      }

      this._progress.finish();
      this.setData({
        resultUrl: asset.url,
        resultCloudFileId: asset.cloudFileId || "",
        resultTaskId: asset.taskId || task_id,
      });
      addFromTask(task, asset.url);
      wx.showToast({ title: "完成", icon: "success" });
    } catch (err) {
      const msg = err.message || "失败";
      if (taskId) {
        addFailed({
          id: taskId,
          mode: "facade-transfer",
          wan_target,
          wan_size,
          error: msg,
        });
      }
      wx.showToast({ title: msg.slice(0, 36), icon: "none" });
    } finally {
      if (this._progress && !this.data.resultUrl) {
        this._progress.stop();
      }
      this.setData({ loading: false });
    }
  },

  previewResult() {
    if (!this.data.resultUrl) return;
    wx.previewImage({ urls: [this.data.resultUrl] });
  },

  toggleRefinement() {
    this.setData({ refinementOpen: !this.data.refinementOpen });
  },

  onRefinementCategoryTap(e) {
    const id = e.currentTarget.dataset.id;
    this.setData({
      refinementCategory: this.data.refinementCategory === id ? "" : id,
    });
  },

  onRefinementInput(e) {
    this.setData({ refinementFeedback: e.detail.value });
  },

  refineResult() {
    return refineCurrentResult(this, { mode: "facade-transfer" });
  },

  async saveResult() {
    if (!this.data.resultUrl && !this.data.resultCloudFileId) {
      wx.showToast({ title: "暂无成图", icon: "none" });
      return;
    }
    this.setData({ saving: true });
    try {
      await saveImageToAlbum({
        url: this.data.resultUrl,
        cloudFileId: this.data.resultCloudFileId || undefined,
        taskId: this.data.resultTaskId || undefined,
      });
      wx.showToast({ title: "已保存到相册", icon: "success" });
    } catch (err) {
      wx.showToast({
        title: (err.message || "保存失败").slice(0, 20),
        icon: "none",
      });
    } finally {
      this.setData({ saving: false });
    }
  },
});

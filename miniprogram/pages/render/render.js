const {
  uploadCloud,
  createCloudTask,
  pollTask,
  resolveImageUrl,
  resolveImageAsset,
} = require("../../utils/api");
const { saveImageToAlbum } = require("../../utils/save-image");
const { WAN_MODELS, defaultModelIndex } = require("../../utils/wan-options");
const { addFromTask, addFailed } = require("../../utils/history");
const { createTaskProgress } = require("../../utils/progress");
const {
  REFINEMENT_CATEGORIES,
  refineCurrentResult,
} = require("../../utils/refinement");
const {
  ATMOSPHERE_PRESETS,
  defaultAtmosphere,
} = require("../../utils/atmosphere-presets");

Page({
  data: {
    suPath: "",
    suPreview: "",
    moodPath: "",
    moodPreview: "",
    atmospherePresets: ATMOSPHERE_PRESETS,
    atmosphere: defaultAtmosphere,
    sceneFigures: false,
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

  pickMood() {
    wx.chooseMedia({
      count: 1,
      mediaType: ["image"],
      success: (res) => {
        const path = res.tempFiles[0].tempFilePath;
        this.setData({ moodPath: path, moodPreview: path });
      },
    });
  },

  clearSu() {
    this.setData({ suPath: "", suPreview: "" });
  },

  clearMood() {
    this.setData({ moodPath: "", moodPreview: "" });
  },

  onModelChange(e) {
    this.setData({ modelIndex: Number(e.detail.value) });
  },

  onSizeChange(e) {
    this.setData({ sizeIndex: Number(e.detail.value) });
  },

  onSceneFiguresChange(e) {
    this.setData({ sceneFigures: Boolean(e.detail.value) });
  },

  onAtmosphereTap(e) {
    const id = e.currentTarget.dataset.id;
    if (this.data.moodPreview && id !== "auto") {
      wx.showToast({ title: "已有氛围参考图，将优先参考图", icon: "none" });
    }
    this.setData({ atmosphere: id });
  },

  async submit() {
    if (!this.data.suPath) {
      wx.showToast({ title: "请先选择 SU 截图", icon: "none" });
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
      if (!su.tempUrl) throw new Error("获取 SU 图临时链接失败");

      let moodUrl;
      let moodFileId;
      if (this.data.moodPath) {
        const mood = await uploadCloud(this.data.moodPath, "uploads/mood");
        moodUrl = mood.tempUrl;
        moodFileId = mood.fileID;
      }

      this._progress.setPhase("create");
      const { task_id } = await createCloudTask({
        mode: "model-render",
        wan_target,
        wan_size,
        atmosphere: this.data.atmosphere,
        scene_figures: this.data.sceneFigures,
        su_file_url: su.tempUrl,
        su_file_id: su.fileID,
        mood_file_url: moodUrl,
        mood_file_id: moodFileId,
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
      const msg = err.errMsg || err.message || "失败";
      console.error("[render]", msg, err);
      if (taskId) {
        addFailed({
          id: taskId,
          mode: "model-render",
          wan_target,
          wan_size,
          error: msg,
        });
      }
      wx.showToast({ title: msg.slice(0, 36), icon: "none", duration: 3500 });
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
    return refineCurrentResult(this, { mode: "model-render" });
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

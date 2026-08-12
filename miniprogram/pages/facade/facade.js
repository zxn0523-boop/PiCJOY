const { uploadCloud, createCloudTask, pollTask, resolveImageAsset } = require("../../utils/api");
const { saveImageToAlbum } = require("../../utils/save-image");
const { WAN_MODELS, defaultModelIndex } = require("../../utils/wan-options");
const { addFromTask, addFailed } = require("../../utils/history");
const { createTaskProgress } = require("../../utils/progress");
const {
  REFINEMENT_CATEGORIES,
  refineCurrentResult,
} = require("../../utils/refinement");
const { createAttemptId, trackEvent } = require("../../utils/telemetry");
const {
  trackResultImageError,
  trackResultImageLoad,
} = require("../../utils/result-image-telemetry");
const {
  feedbackData,
  rateResult,
  selectResultIssue,
} = require("../../utils/result-feedback");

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
    resultRootTaskId: "",
    revisionNo: 0,
    refinementOpen: false,
    refinementCategories: REFINEMENT_CATEGORIES,
    refinementCategory: "",
    refinementFeedback: "",
    ...feedbackData(),
  },

  onLoad() {
    trackEvent("page_view", { mode: "facade-transfer", properties: { page: "facade" } });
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
        trackEvent("image_selected", {
          mode: "facade-transfer",
          properties: { asset_type: "su" },
        });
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
        trackEvent("image_selected", {
          mode: "facade-transfer",
          properties: { asset_type: "facade" },
        });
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
      ...feedbackData(),
    });
    this._progress = createTaskProgress(this);
    this._progress.start();

    const wan_target = this.data.wanModelIds[this.data.modelIndex];
    const wan_size = this.data.sizes[this.data.sizeIndex];
    let taskId = null;
    const attemptId = createAttemptId();
    const startedAt = Date.now();
    trackEvent("generation_submitted", {
      mode: "facade-transfer",
      attemptId,
      properties: { wan_target, wan_size },
    });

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
      trackEvent("generation_created", {
        mode: "facade-transfer",
        attemptId,
        taskId,
        rootTaskId: taskId,
        properties: { wan_target, wan_size },
      });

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
        resultRootTaskId: task.root_task_id || task.id || task_id,
      });
      trackEvent("generation_succeeded", {
        mode: "facade-transfer",
        attemptId,
        taskId: asset.taskId || task_id,
        rootTaskId: task.root_task_id || task.id || task_id,
        properties: {
          wan_target,
          wan_size,
          duration_ms: Date.now() - startedAt,
          revision_no: 0,
        },
      });
      addFromTask(task, asset.url);
      wx.showToast({ title: "完成", icon: "success" });
    } catch (err) {
      const msg = err.message || "失败";
      trackEvent("generation_failed", {
        mode: "facade-transfer",
        attemptId,
        taskId,
        rootTaskId: taskId,
        properties: {
          wan_target,
          wan_size,
          duration_ms: Date.now() - startedAt,
          error_stage: taskId ? "generation" : "upload_or_create",
          error_summary: msg,
        },
      });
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

  onResultImageLoad() {
    trackResultImageLoad(this, "facade-transfer");
  },

  onResultImageError(event) {
    trackResultImageError(this, "facade-transfer", event);
  },

  toggleRefinement() {
    const opening = !this.data.refinementOpen;
    this.setData({ refinementOpen: opening });
    if (opening) {
      trackEvent("refinement_opened", {
        mode: "facade-transfer",
        taskId: this.data.resultTaskId,
        rootTaskId: this.data.resultRootTaskId || this.data.resultTaskId,
        properties: { revision_no: this.data.revisionNo },
      });
    }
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

  onResultRatingTap(event) {
    rateResult(this, event, "facade-transfer");
  },

  onResultIssueTap(event) {
    selectResultIssue(this, event, "facade-transfer");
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
      trackEvent("image_save_succeeded", {
        mode: "facade-transfer",
        taskId: this.data.resultTaskId,
        rootTaskId: this.data.resultRootTaskId || this.data.resultTaskId,
        properties: { revision_no: this.data.revisionNo },
      });
      wx.showToast({ title: "已保存到相册", icon: "success" });
    } catch (err) {
      trackEvent("image_save_failed", {
        mode: "facade-transfer",
        taskId: this.data.resultTaskId,
        rootTaskId: this.data.resultRootTaskId || this.data.resultTaskId,
        properties: {
          revision_no: this.data.revisionNo,
          error_stage: "save",
          error_summary: err.message || "保存失败",
        },
      });
      wx.showToast({
        title: (err.message || "保存失败").slice(0, 20),
        icon: "none",
      });
    } finally {
      this.setData({ saving: false });
    }
  },
});

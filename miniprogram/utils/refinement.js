const {
  createRefinementTask,
  pollTask,
  resolveImageAsset,
} = require("./api");
const { addFromTask, addFailed } = require("./history");
const { createTaskProgress } = require("./progress");

const REFINEMENT_CATEGORIES = [
  { id: "structure", label: "建筑结构" },
  { id: "material", label: "材质" },
  { id: "lighting", label: "光影" },
  { id: "landscape", label: "配景" },
  { id: "composition", label: "构图" },
  { id: "style", label: "风格" },
];

async function refineCurrentResult(page, { mode }) {
  const parentTaskId = page.data.resultTaskId;
  const feedback = String(page.data.refinementFeedback || "").trim();
  if (!parentTaskId || !page.data.resultUrl) {
    wx.showToast({ title: "请先完成一次生成", icon: "none" });
    return;
  }
  if (feedback.length < 2) {
    wx.showToast({ title: "请描述需要改进的内容", icon: "none" });
    return;
  }

  page.setData({ loading: true });
  page._progress = createTaskProgress(page);
  page._progress.start();
  page._progress.setPhase("create");
  let taskId = null;
  let completed = false;

  try {
    const created = await createRefinementTask(parentTaskId, {
      category: page.data.refinementCategory || "other",
      feedback,
    });
    taskId = created.task_id;
    const task = await pollTask(taskId, {
      onProgress: (body) => {
        const key = body.status || body.phase;
        if (key && key !== "done" && key !== "failed") {
          page._progress.setPhase(key);
        }
      },
    });
    const asset = await resolveImageAsset(task);
    if (!asset.url && !asset.cloudFileId) {
      throw new Error("优化任务未返回成图");
    }

    completed = true;
    page._progress.finish();
    page.setData({
      resultUrl: asset.url,
      resultCloudFileId: asset.cloudFileId || "",
      resultTaskId: asset.taskId || taskId,
      revisionNo: Number(task.revision_no) || 0,
      refinementOpen: false,
      refinementCategory: "",
      refinementFeedback: "",
    });
    addFromTask(task, asset.url);
    wx.showToast({ title: "优化完成，上一版已保留", icon: "none" });
  } catch (err) {
    const msg = err.errMsg || err.message || "优化失败";
    console.error("[refinement]", msg, err);
    if (taskId) {
      addFailed({
        id: taskId,
        mode,
        wan_target: page.data.wanModelIds?.[page.data.modelIndex],
        wan_size: page.data.sizes?.[page.data.sizeIndex],
        error: msg,
      });
    }
    wx.showToast({ title: msg.slice(0, 36), icon: "none", duration: 3500 });
  } finally {
    if (!completed && page._progress) page._progress.stop();
    page.setData({ loading: false });
  }
}

module.exports = {
  REFINEMENT_CATEGORIES,
  refineCurrentResult,
};

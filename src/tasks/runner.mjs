import { performance } from "node:perf_hooks";

import { getApiKeysOrThrow } from "../config/env.mjs";
import {
  normalizeMode,
  normalizeWanSize,
  normalizeWanTarget,
} from "../config/wan.mjs";
import { normalizeAtmosphere } from "../config/atmosphere.mjs";
import { normalizeSceneFigures } from "../config/scene-figures.mjs";
import {
  resolveRefinementFiles,
  resolveTaskFilesFromIds,
  resolveTaskFilesFromUrls,
} from "../adapters/cloud-files.mjs";
import { formatApiError } from "../lib/errors.mjs";
import { attachCloudGenerationUrls } from "../services/cloud-result.mjs";
import { runFacadeTransfer } from "../services/facade-transfer.mjs";
import { runModelRender } from "../services/model-render.mjs";
import { runRefinement } from "../services/refinement.mjs";
import { createTask, getTask, updateTask } from "./store.mjs";

const running = new Set();

const METRIC_KEYS = {
  prepare: "prepare_ms",
  preparing: "prepare_ms",
  analyzing: "analysis_ms",
  generating: "generation_ms",
  result_transfer: "result_transfer_ms",
};

export function createTaskMetrics(now = () => performance.now()) {
  const startedAt = now();
  const durations = {};
  let activeKey = null;
  let activeSince = startedAt;
  let stoppedAt = null;

  const closeActive = (at) => {
    if (!activeKey) return;
    durations[activeKey] = (durations[activeKey] || 0) + Math.max(0, at - activeSince);
  };

  return {
    enter(phase) {
      if (stoppedAt !== null) return;
      const nextKey = METRIC_KEYS[phase] || null;
      if (!nextKey || nextKey === activeKey) return;
      const at = now();
      closeActive(at);
      activeKey = nextKey;
      activeSince = at;
    },
    finish() {
      if (stoppedAt === null) {
        stoppedAt = now();
        closeActive(stoppedAt);
        activeKey = null;
      }

      const metrics = { schema_version: 1 };
      let measuredMs = 0;
      for (const key of new Set(Object.values(METRIC_KEYS))) {
        if (durations[key] === undefined) continue;
        const value = Math.max(0, Math.round(durations[key]));
        metrics[key] = value;
        measuredMs += value;
      }
      metrics.server_total_ms = Math.max(0, Math.round(stoppedAt - startedAt));
      metrics.overhead_ms = Math.max(0, metrics.server_total_ms - measuredMs);
      return metrics;
    },
  };
}

export function assertGenerationSucceeded(result) {
  const generation = result?.generation;
  if (generation?.ok && (generation.data_url || generation.image_url || generation.remote_url)) {
    return result;
  }
  const err = new Error(generation?.error || "生图服务未返回图片，请稍后重试");
  err.code = generation?.error_code || "GENERATION_FAILED";
  throw err;
}

function fileFromUpload(uploaded) {
  if (!uploaded?.buffer?.length) return null;
  return uploaded;
}

export async function enqueueTask({
  mode,
  wanTarget,
  wanSize,
  fileIds,
  fileUrls,
  files,
  openid,
  atmospherePreset,
  sceneFigures,
  taskType = "initial",
  parentTaskId = null,
  rootTaskId = null,
  revisionNo = 0,
  refinementFeedback = null,
  refinementCategory = null,
  refinementSources = null,
  previousPrompt = null,
}) {
  const task = await createTask({
    mode,
    wan_target: wanTarget,
    wan_size: wanSize,
    atmosphere_preset: normalizeAtmosphere(atmospherePreset),
    scene_figures: normalizeSceneFigures(sceneFigures),
    task_type: taskType,
    parent_task_id: parentTaskId,
    root_task_id: rootTaskId,
    revision_no: revisionNo,
    refinement_feedback: refinementFeedback,
    refinement_category: refinementCategory,
    refinement_sources: refinementSources,
    previous_prompt: previousPrompt,
    file_ids: fileIds || null,
    file_urls: fileUrls || null,
    files: files || null,
    openid: openid || "local",
    status: "pending",
    phase: null,
    result: null,
    error: null,
    metrics: null,
  });

  setImmediate(() => {
    runTask(task.id).catch((err) => {
      console.error("Task runner error:", err);
    });
  });

  return task;
}

async function resolveTaskFiles(task) {
  if (task.files?.file) {
    return task.files;
  }
  if (task.file_urls?.su) {
    return resolveTaskFilesFromUrls(task.file_urls);
  }
  if (task.file_ids?.su) {
    return resolveTaskFilesFromIds(task.file_ids);
  }
  throw new Error("任务缺少图片地址（su_file_url）");
}

async function runTask(taskId) {
  if (running.has(taskId)) return;
  running.add(taskId);

  const task = await getTask(taskId);
  if (!task) {
    running.delete(taskId);
    return;
  }

  const { mode, wan_target, wan_size } = task;
  const timing = createTaskMetrics();
  const onPhase = (phase) => {
    timing.enter(phase);
    updateTask(taskId, { status: phase, phase }).catch((err) => {
      console.error("updateTask phase error:", err);
    });
  };

  try {
    const initialPhase = task.task_type === "refinement" ? "preparing" : "analyzing";
    await updateTask(taskId, { status: initialPhase, phase: initialPhase });
    timing.enter("prepare");
    const keys = getApiKeysOrThrow();

    let result;
    if (task.task_type === "refinement") {
      const files = await resolveRefinementFiles(task.refinement_sources);
      result = await runRefinement({
        ...keys,
        previousFile: files.previous,
        originalFile: files.original,
        wanTarget: wan_target,
        wanSize: wan_size,
        feedback: task.refinement_feedback,
        category: task.refinement_category,
        previousPrompt: task.previous_prompt,
        onPhase,
      });
    } else if (mode === "facade-transfer") {
      const files = await resolveTaskFiles(task);
      const suFile = fileFromUpload(files.file);
      const facadeFile = fileFromUpload(files.facade_reference);
      if (!suFile || !facadeFile) {
        throw new Error("立面迁移任务缺少 SU 截图或立面参考图");
      }
      result = await runFacadeTransfer({
        ...keys,
        suFile,
        facadeFile,
        wanTarget: wan_target,
        wanSize: wan_size,
        onPhase,
      });
    } else {
      const files = await resolveTaskFiles(task);
      const suFile = fileFromUpload(files.file);
      if (!suFile) {
        throw new Error("模型渲染任务缺少 SU 截图");
      }
      result = await runModelRender({
        ...keys,
        suFile,
        moodFile: fileFromUpload(files.mood_reference),
        wanTarget: wan_target,
        wanSize: wan_size,
        atmospherePreset: task.atmosphere_preset,
        sceneFigures: task.scene_figures,
        onPhase,
      });
    }

    assertGenerationSucceeded(result);
    timing.enter("result_transfer");
    const finalResult = await attachCloudGenerationUrls(result, taskId);
    const metrics = timing.finish();

    await updateTask(taskId, {
      status: "done",
      phase: "done",
      result: finalResult,
      error: null,
      metrics,
    });
  } catch (err) {
    const detail = formatApiError(err);
    const metrics = timing.finish();
    console.error(`Task ${taskId} failed:`, detail);
    await updateTask(taskId, {
      status: "failed",
      phase: "failed",
      error: detail,
      metrics,
    });
  } finally {
    running.delete(taskId);
  }
}

export function parseTaskBody(body) {
  const mode = normalizeMode(body?.mode);
  const wanTarget = normalizeWanTarget(body?.wan_target);
  const wanSize = normalizeWanSize(wanTarget, body?.wan_size);
  const atmosphere = normalizeAtmosphere(body?.atmosphere);
  const sceneFigures = normalizeSceneFigures(body?.scene_figures);
  return { mode, wanTarget, wanSize, atmosphere, sceneFigures };
}

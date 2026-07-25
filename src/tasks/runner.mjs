import { getApiKeysOrThrow } from "../config/env.mjs";
import {
  normalizeMode,
  normalizeWanSize,
  normalizeWanTarget,
} from "../config/wan.mjs";
import { normalizeAtmosphere } from "../config/atmosphere.mjs";
import { normalizeSceneFigures } from "../config/scene-figures.mjs";
import {
  resolveTaskFilesFromIds,
  resolveTaskFilesFromUrls,
} from "../adapters/cloud-files.mjs";
import { formatApiError } from "../lib/errors.mjs";
import { attachCloudGenerationUrls } from "../services/cloud-result.mjs";
import { runFacadeTransfer } from "../services/facade-transfer.mjs";
import { runModelRender } from "../services/model-render.mjs";
import { createTask, getTask, updateTask } from "./store.mjs";

const running = new Set();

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
}) {
  const task = await createTask({
    mode,
    wan_target: wanTarget,
    wan_size: wanSize,
    atmosphere_preset: normalizeAtmosphere(atmospherePreset),
    scene_figures: normalizeSceneFigures(sceneFigures),
    file_ids: fileIds || null,
    file_urls: fileUrls || null,
    files: files || null,
    openid: openid || "local",
    status: "pending",
    phase: null,
    result: null,
    error: null,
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
  const onPhase = (phase) => {
    updateTask(taskId, { status: phase, phase }).catch((err) => {
      console.error("updateTask phase error:", err);
    });
  };

  try {
    await updateTask(taskId, { status: "analyzing", phase: "analyzing" });
    const keys = getApiKeysOrThrow();
    const files = await resolveTaskFiles(task);

    let result;
    if (mode === "facade-transfer") {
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

    const finalResult = await attachCloudGenerationUrls(result, taskId);

    await updateTask(taskId, {
      status: "done",
      phase: "done",
      result: finalResult,
      error: null,
    });
  } catch (err) {
    const detail = formatApiError(err);
    console.error(`Task ${taskId} failed:`, detail);
    await updateTask(taskId, {
      status: "failed",
      phase: "failed",
      error: detail,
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

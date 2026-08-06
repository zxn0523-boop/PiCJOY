import express from "express";

import { isCloudEnv, openIdFromRequest, useManualTcbKeys } from "../lib/cloudbase.mjs";
import { formatApiError } from "../lib/errors.mjs";
import { validateApiKeys } from "../middleware/keys.mjs";
import {
  normalizeRefinementCategory,
  normalizeRefinementFeedback,
} from "../services/prompts/refinement.mjs";
import { enqueueTask, parseTaskBody } from "../tasks/runner.mjs";
import { getTask, taskPublicView } from "../tasks/store.mjs";

export function registerCloudRoutes(app) {
  app.use("/api/cloud", express.json({ limit: "1mb" }));

  app.get("/api/cloud/health", (_req, res) => {
    res.json({
      ok: true,
      cloud: isCloudEnv(),
      tcb_env: process.env.TCB_ENV || null,
      tcb_credential: useManualTcbKeys() ? "manual_keys" : "platform_injected",
      image_transfer: "su_file_url (推荐，绕过云托管读云存储签名问题)",
    });
  });

  app.post("/api/cloud/tasks", async (req, res) => {
    const keys = validateApiKeys(res);
    if (!keys) return;

    const openid = openIdFromRequest(req);
    const allowPublic = process.env.ALLOW_PUBLIC_CLOUD_API === "1";
    if (isCloudEnv() && !openid && !allowPublic) {
      return res.status(401).json({
        detail: "需 callContainer 或 ALLOW_PUBLIC_CLOUD_API=1",
      });
    }

    const { mode, wanTarget, wanSize, atmosphere, sceneFigures } = parseTaskBody(req.body);
    const suUrl = req.body?.su_file_url?.trim();
    const suId = req.body?.su_file_id?.trim();

    if (!suUrl && !suId) {
      return res.status(400).json({ detail: "缺少 su_file_url（推荐）或 su_file_id" });
    }

    if (mode === "facade-transfer") {
      const hasFacade =
        req.body?.facade_file_url?.trim() || req.body?.facade_file_id?.trim();
      if (!hasFacade) {
        return res.status(400).json({ detail: "立面迁移需 facade_file_url" });
      }
    }

    const task = await enqueueTask({
      mode,
      wanTarget,
      wanSize,
      atmospherePreset: atmosphere,
      sceneFigures,
      openid: openid || (allowPublic ? "public" : "local"),
      fileUrls: suUrl
        ? {
            su: suUrl,
            mood: req.body?.mood_file_url?.trim() || null,
            facade: req.body?.facade_file_url?.trim() || null,
          }
        : null,
      fileIds: suId
        ? {
            su: suId,
            mood: req.body?.mood_file_id?.trim() || null,
            facade: req.body?.facade_file_id?.trim() || null,
          }
        : null,
    });

    console.log(`[cloud] task created ${task.id} mode=${mode} via=${suUrl ? "url" : "id"}`);

    return res.status(202).json({
      task_id: task.id,
      status: task.status,
      mode: task.mode,
      poll_path: `/api/cloud/tasks/${task.id}`,
    });
  });

  app.post("/api/cloud/tasks/:id/refine", async (req, res) => {
    const keys = validateApiKeys(res);
    if (!keys) return;

    const parent = await getTask(req.params.id);
    if (!parent) {
      return res.status(404).json({ detail: "上一版任务不存在" });
    }

    const openid = openIdFromRequest(req);
    const allowPublic = process.env.ALLOW_PUBLIC_CLOUD_API === "1";
    if (isCloudEnv() && !openid && !allowPublic) {
      return res.status(401).json({ detail: "需通过 callContainer 发起优化重绘" });
    }
    if (
      isCloudEnv() &&
      parent.openid &&
      openid &&
      parent.openid !== openid &&
      !allowPublic
    ) {
      return res.status(403).json({ detail: "无权修改该任务" });
    }

    const generation = parent.result?.generation;
    if (parent.status !== "done" || !generation?.ok) {
      return res.status(409).json({ detail: "只有成功完成的成图可以继续优化" });
    }

    const feedback = normalizeRefinementFeedback(req.body?.feedback);
    if (feedback.length < 2) {
      return res.status(400).json({ detail: "请具体描述需要改进的内容" });
    }
    if (feedback.length > 500) {
      return res.status(400).json({ detail: "修改要求不能超过 500 个字符" });
    }
    const category = normalizeRefinementCategory(req.body?.category);

    const rootId = parent.root_task_id || parent.id;
    const root = rootId === parent.id ? parent : await getTask(rootId);
    const original = root || parent;
    const previousUrl = generation.image_url || generation.remote_url || null;
    const previousFileId = generation.cloud_file_id || null;
    if (!previousUrl && !previousFileId) {
      return res.status(409).json({ detail: "上一版成图已不可读取，请重新生成" });
    }

    const task = await enqueueTask({
      mode: parent.mode,
      wanTarget: parent.wan_target,
      wanSize: parent.wan_size,
      atmospherePreset: parent.atmosphere_preset,
      sceneFigures: parent.scene_figures,
      openid: parent.openid || openid || (allowPublic ? "public" : "local"),
      taskType: "refinement",
      parentTaskId: parent.id,
      rootTaskId: rootId,
      revisionNo: (Number(parent.revision_no) || 0) + 1,
      refinementFeedback: feedback,
      refinementCategory: category,
      refinementSources: {
        previous_url: previousUrl,
        previous_file_id: previousFileId,
        original_url: original.file_urls?.su || null,
        original_file_id: original.file_ids?.su || null,
      },
      previousPrompt:
        generation.prompt_used || parent.previous_prompt || null,
    });

    console.log(
      `[cloud] refinement created ${task.id} parent=${parent.id} revision=${task.revision_no}`
    );
    return res.status(202).json({
      task_id: task.id,
      status: task.status,
      mode: task.mode,
      revision_no: task.revision_no,
      poll_path: `/api/cloud/tasks/${task.id}`,
    });
  });

  app.get("/api/cloud/tasks/:id", async (req, res) => {
    const task = await getTask(req.params.id);
    if (!task) {
      return res.status(404).json({ detail: "任务不存在", status: "not_found" });
    }

    if (isCloudEnv()) {
      const openid = openIdFromRequest(req);
      const allowPublic = process.env.ALLOW_PUBLIC_CLOUD_API === "1";
      if (task.openid && openid && task.openid !== openid && !allowPublic) {
        return res.status(403).json({ detail: "无权查看该任务", status: "forbidden" });
      }
    }

    return res.json(taskPublicView(task));
  });

  app.get("/api/cloud/tasks/:id/image-data", async (req, res) => {
    const task = await getTask(req.params.id);
    if (!task) {
      return res.status(404).json({ detail: "任务不存在", status: "not_found" });
    }

    if (isCloudEnv()) {
      const openid = openIdFromRequest(req);
      const allowPublic = process.env.ALLOW_PUBLIC_CLOUD_API === "1";
      if (task.openid && openid && task.openid !== openid && !allowPublic) {
        return res.status(403).json({ detail: "无权查看该任务", status: "forbidden" });
      }
    }

    if (task.status !== "done") {
      return res.status(404).json({ detail: "任务未完成" });
    }

    const g = task.result?.generation;
    const srcUrl = g?.image_url || g?.remote_url;
    if (!g?.ok || !srcUrl) {
      return res.status(404).json({ detail: "无可用成图" });
    }

    try {
      const resp = await fetch(srcUrl, { signal: AbortSignal.timeout(60_000) });
      if (!resp.ok) {
        return res
          .status(502)
          .json({ detail: `拉取图片失败 HTTP ${resp.status}` });
      }
      const mime = resp.headers.get("content-type") || "image/png";
      const buf = Buffer.from(await resp.arrayBuffer());
      return res.json({
        mime,
        base64: buf.toString("base64"),
        size: buf.length,
      });
    } catch (err) {
      const detail = formatApiError(err);
      console.error(`[cloud] image-data ${task.id}:`, detail);
      return res.status(502).json({ detail: `拉取图片失败：${detail}` });
    }
  });
}

import { resolveApiConfig } from "../config/env.mjs";
import {
  WAN_TARGETS,
  WAN_SIZE_OPTIONS,
  MODES,
  allowedWanSizes,
  normalizeWanSize,
  normalizeWanTarget,
} from "../config/wan.mjs";
import { ATMOSPHERE_LIST } from "../config/atmosphere.mjs";
import { normalizeAtmosphere } from "../config/atmosphere.mjs";
import { normalizeSceneFigures } from "../config/scene-figures.mjs";
import { formatApiError } from "../lib/errors.mjs";
import { requirePrivateGenerationApi } from "../middleware/auth.mjs";
import { validateApiKeys } from "../middleware/keys.mjs";
import {
  facadeTransferUpload,
  modelRenderUpload,
} from "../middleware/upload.mjs";
import { runFacadeTransfer } from "../services/facade-transfer.mjs";
import { runModelRender } from "../services/model-render.mjs";

export function registerApiRoutes(app) {
  app.get("/api/config", (_req, res) => {
    const cfg = resolveApiConfig();
    res.json({
      model: cfg.model,
      base_url: cfg.baseURL,
      provider: cfg.baseURL.includes("dashscope") ? "dashscope" : "siliconflow",
      wan_targets: Object.values(WAN_TARGETS).map((t) => ({
        id: t.id,
        label: t.label,
        sizes: allowedWanSizes(t.id),
      })),
      wan_sizes: WAN_SIZE_OPTIONS,
      default_wan_target: "wan2.7-image",
      default_wan_size: "2K",
      atmosphere_presets: ATMOSPHERE_LIST.map(({ id, label }) => ({
        id,
        label,
      })),
      modes: MODES.map(({ id, label, path: p, api_sync, api_async }) => ({
        id,
        label,
        path: p,
        api_sync,
        api_async,
      })),
    });
  });

  app.post(
    "/api/analyze",
    requirePrivateGenerationApi,
    modelRenderUpload,
    async (req, res) => {
      const keys = validateApiKeys(res);
      if (!keys) return;

      const file = req.files?.file?.[0];
      const moodFile = req.files?.mood_reference?.[0];

      if (!file?.buffer?.length) {
        return res.status(400).json({ detail: "请上传 SketchUp 截图（必填）" });
      }

      const wanTarget = normalizeWanTarget(req.body?.wan_target);
      const wanSize = normalizeWanSize(wanTarget, req.body?.wan_size);
      const atmosphere = normalizeAtmosphere(req.body?.atmosphere);
      const sceneFigures = normalizeSceneFigures(req.body?.scene_figures);

      try {
        const result = await runModelRender({
          ...keys,
          suFile: file,
          moodFile,
          wanTarget,
          wanSize,
          atmospherePreset: atmosphere,
          sceneFigures,
        });
        return res.json(result);
      } catch (err) {
        const detail = formatApiError(err);
        console.error("API error:", detail);
        return res.status(502).json({ detail: `模型 API 请求失败：${detail}` });
      }
    }
  );

  app.post(
    "/api/facade-transfer",
    requirePrivateGenerationApi,
    facadeTransferUpload,
    async (req, res) => {
      const keys = validateApiKeys(res);
      if (!keys) return;

      const file = req.files?.file?.[0];
      const facadeFile = req.files?.facade_reference?.[0];

      if (!file?.buffer?.length) {
        return res.status(400).json({ detail: "请上传 SU 体块截图（必填）" });
      }
      if (!facadeFile?.buffer?.length) {
        return res.status(400).json({ detail: "请上传立面参考图（必填）" });
      }

      const wanTarget = normalizeWanTarget(req.body?.wan_target);
      const wanSize = normalizeWanSize(wanTarget, req.body?.wan_size);

      try {
        const result = await runFacadeTransfer({
          ...keys,
          suFile: file,
          facadeFile,
          wanTarget,
          wanSize,
        });
        return res.json(result);
      } catch (err) {
        const detail = formatApiError(err);
        console.error("API error:", detail);
        return res.status(502).json({ detail: `模型 API 请求失败：${detail}` });
      }
    }
  );
}

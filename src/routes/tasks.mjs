import { requirePrivateGenerationApi } from "../middleware/auth.mjs";
import { validateApiKeys } from "../middleware/keys.mjs";
import { taskUpload } from "../middleware/upload.mjs";
import { enqueueTask, parseTaskBody } from "../tasks/runner.mjs";
import { getTask, taskPublicView } from "../tasks/store.mjs";

export function registerTaskRoutes(app) {
  app.post(
    "/api/tasks",
    requirePrivateGenerationApi,
    taskUpload,
    async (req, res) => {
      const keys = validateApiKeys(res);
      if (!keys) return;

      const file = req.files?.file?.[0];
      if (!file?.buffer?.length) {
        return res.status(400).json({ detail: "请上传 SU 截图（file，必填）" });
      }

      const { mode, wanTarget, wanSize, atmosphere, sceneFigures } =
        parseTaskBody(req.body);
      const moodFile = req.files?.mood_reference?.[0];
      const facadeFile = req.files?.facade_reference?.[0];

      if (mode === "facade-transfer" && !facadeFile?.buffer?.length) {
        return res
          .status(400)
          .json({ detail: "立面迁移模式需上传 facade_reference（必填）" });
      }

      const task = await enqueueTask({
        mode,
        wanTarget,
        wanSize,
        atmospherePreset: atmosphere,
        sceneFigures,
        files: {
          file,
          mood_reference: moodFile,
          facade_reference: facadeFile,
        },
      });

      return res.status(202).json({
        task_id: task.id,
        status: task.status,
        mode: task.mode,
        poll_url: `/api/tasks/${task.id}`,
      });
    }
  );

  app.get("/api/tasks/:id", requirePrivateGenerationApi, async (req, res) => {
    const task = await getTask(req.params.id);
    if (!task) {
      return res.status(404).json({ detail: "任务不存在" });
    }
    return res.json(taskPublicView(task));
  });
}

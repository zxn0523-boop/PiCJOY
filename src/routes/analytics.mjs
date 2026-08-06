import express from "express";

import { anonymousActorId, normalizeTestEvent } from "../analytics/events.mjs";
import { saveTestEvents } from "../analytics/cloud-db.mjs";
import { isCloudEnv, openIdFromRequest } from "../lib/cloudbase.mjs";
import { getTask } from "../tasks/store.mjs";

const MAX_BATCH_SIZE = 25;

export function registerAnalyticsRoutes(app) {
  app.post(
    "/api/cloud/test-events",
    express.json({ limit: "128kb" }),
    async (req, res) => {
      const openid = openIdFromRequest(req);
      if (isCloudEnv() && !openid) {
        return res.status(401).json({ detail: "测试事件仅允许通过 callContainer 上报" });
      }

      const rawEvents = Array.isArray(req.body?.events) ? req.body.events : [];
      if (!rawEvents.length || rawEvents.length > MAX_BATCH_SIZE) {
        return res.status(400).json({ detail: `每批需包含 1-${MAX_BATCH_SIZE} 条测试事件` });
      }

      let events;
      try {
        events = rawEvents.map(normalizeTestEvent);
      } catch (err) {
        return res.status(400).json({ detail: err.message });
      }

      if (openid && openid !== "devtools") {
        const taskIds = [...new Set(events.map((event) => event.task_id).filter(Boolean))];
        for (const taskId of taskIds) {
          const task = await getTask(taskId);
          if (task?.openid && task.openid !== openid) {
            return res.status(403).json({ detail: "测试事件中的任务不属于当前调用者" });
          }
        }
      }

      const receivedAt = Date.now();
      const actorId = anonymousActorId(openid);
      const records = events.map((event) => ({
        ...event,
        actor_id: actorId,
        received_at: receivedAt,
      }));

      try {
        await saveTestEvents(records);
        return res.status(202).json({ accepted: records.length });
      } catch (err) {
        console.error("[analytics] test event write failed:", err?.message || err);
        return res.status(503).json({ detail: "测试事件暂未写入，客户端将稍后重试" });
      }
    }
  );
}

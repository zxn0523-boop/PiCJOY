import express from "express";

import { registerApiRoutes } from "./routes/api.mjs";
import { registerAnalyticsRoutes } from "./routes/analytics.mjs";
import { registerCloudRoutes } from "./routes/cloud.mjs";
import { registerTaskRoutes } from "./routes/tasks.mjs";
import { registerWebRoutes } from "./routes/web.mjs";

export function createApp() {
  const app = express();

  app.get("/healthz", (_req, res) => {
    res.json({ ok: true, port: Number(process.env.PORT) || 8765 });
  });

  registerWebRoutes(app);
  registerApiRoutes(app);
  registerTaskRoutes(app);
  registerAnalyticsRoutes(app);
  registerCloudRoutes(app);

  return app;
}

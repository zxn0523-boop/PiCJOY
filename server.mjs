/**
 * Entry point — Web + 小程序共用后端
 * Config: apikey.env (SILICON_API_KEY, SILICON_MODEL, SILICON_BASE_URL)
 */

import { createApp } from "./src/app.mjs";
import { PORT, resolveApiConfig } from "./src/config/env.mjs";

const app = createApp();

const HOST = process.env.HOST || "0.0.0.0";

const server = app.listen(PORT, HOST, () => {
  const cfg = resolveApiConfig();
  console.log(`Listening on ${HOST}:${PORT}`);
  console.log(`Model: ${cfg.model}`);
  console.log(`API:   ${cfg.baseURL}`);
  console.log(`TCB_ENV: ${process.env.TCB_ENV || "(未设置)"}`);
  console.log(`Async: POST /api/cloud/tasks → GET /api/cloud/tasks/:id`);
});

server.on("error", (err) => {
  console.error("Server listen error:", err);
  process.exit(1);
});

process.on("unhandledRejection", (err) => {
  console.error("unhandledRejection:", err);
});

process.on("uncaughtException", (err) => {
  console.error("uncaughtException:", err);
});

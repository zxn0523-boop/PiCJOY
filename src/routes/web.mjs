import path from "node:path";

import express from "express";

import { ROOT_DIR } from "../config/env.mjs";

export function registerWebRoutes(app) {
  const staticDir = path.join(ROOT_DIR, "static");

  app.use("/static", express.static(staticDir));

  app.get("/", (_req, res) => {
    res.sendFile(path.join(staticDir, "index.html"));
  });

  app.get("/model-render", (_req, res) => {
    res.sendFile(path.join(staticDir, "model-render.html"));
  });

  app.get("/facade-transfer", (_req, res) => {
    res.sendFile(path.join(staticDir, "facade-transfer.html"));
  });
}

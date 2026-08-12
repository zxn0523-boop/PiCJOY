const { trackEvent } = require("./telemetry");

function urlHost(value) {
  const match = /^https?:\/\/([^/?#]+)/i.exec(String(value || "").trim());
  return match ? match[1].toLowerCase().slice(0, 80) : "";
}

function safeErrorSummary(event) {
  const message = String(event?.detail?.errMsg || "图片组件加载失败");
  return message
    .replace(/https?:\/\/\S+/gi, "[url]")
    .replace(/[?&](?:sign|signature|token|key|secret|credential)=[^\s&]*/gi, "")
    .slice(0, 160);
}

function trackResultImageLoad(page, mode) {
  trackEvent("image_preview_loaded", {
    mode,
    taskId: page.data.resultTaskId,
    rootTaskId: page.data.resultRootTaskId || page.data.resultTaskId,
    properties: {
      revision_no: Number(page.data.revisionNo) || 0,
      has_cloud_file: Boolean(page.data.resultCloudFileId),
      url_host: urlHost(page.data.resultUrl),
    },
  });
}

function trackResultImageError(page, mode, event) {
  const errorSummary = safeErrorSummary(event);
  console.warn("[result-image] preview failed", {
    taskId: page.data.resultTaskId || null,
    revisionNo: Number(page.data.revisionNo) || 0,
    hasCloudFile: Boolean(page.data.resultCloudFileId),
    urlHost: urlHost(page.data.resultUrl),
    error: errorSummary,
  });
  trackEvent("image_preview_failed", {
    mode,
    taskId: page.data.resultTaskId,
    rootTaskId: page.data.resultRootTaskId || page.data.resultTaskId,
    properties: {
      revision_no: Number(page.data.revisionNo) || 0,
      has_cloud_file: Boolean(page.data.resultCloudFileId),
      url_host: urlHost(page.data.resultUrl),
      error_stage: "image_component",
      error_summary: errorSummary,
    },
  });
}

module.exports = { trackResultImageError, trackResultImageLoad };

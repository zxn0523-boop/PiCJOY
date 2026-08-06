const {
  CLOUD_HOSTING_ENV,
  CLOUD_SERVICE,
} = require("../config");

function isRetryableError(err) {
  const text = `${err?.message || ""} ${err?.errMsg || ""}`;
  return /timeout|timed out|超时|502|503|fail/i.test(text);
}

function unwrapContainerRes(res) {
  const code = res.statusCode || 200;
  let body = res.data;
  if (typeof body === "string") {
    if (/^\s*<!DOCTYPE/i.test(body) || /^\s*<html/i.test(body)) {
      const err = new Error("接口返回 HTML 页面（多为 404），请检查云托管是否已部署最新代码");
      err.statusCode = code;
      throw err;
    }
    try {
      body = JSON.parse(body);
    } catch {
      body = { detail: body.slice(0, 120) };
    }
  }
  if (code >= 400) {
    let msg = body?.detail || body?.error;
    if (!msg && typeof res.data === "string" && res.data.includes("502")) {
      msg = "云托管 502：容器未响应，请查看运行日志";
    }
    if (!msg) msg = `请求失败 HTTP ${code}`;
    if (code === 404 && !body?.detail) {
      msg = `404：检查 CLOUD_HOSTING_ENV / CLOUD_SERVICE`;
    }
    const err = new Error(msg);
    err.statusCode = code;
    err.body = body;
    throw err;
  }
  return body || {};
}

function callApi(path, { method = "GET", data, timeout = 60000 } = {}) {
  return wx.cloud
    .callContainer({
      config: { env: CLOUD_HOSTING_ENV },
      path,
      method,
      header: {
        "X-WX-SERVICE": CLOUD_SERVICE,
        "content-type": "application/json",
      },
      data,
      timeout,
    })
    .then(unwrapContainerRes);
}

function uploadCloud(localPath, cloudDir) {
  const ext = (localPath.match(/\.(\w+)$/) || [, "jpg"])[1];
  const cloudPath = `${cloudDir}/${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;
  return wx.cloud
    .uploadFile({ cloudPath, filePath: localPath })
    .then((res) =>
      wx.cloud.getTempFileURL({
        fileList: [{ fileID: res.fileID, maxAge: 7200 }],
      }).then((urlRes) => ({
        fileID: res.fileID,
        tempUrl: urlRes.fileList?.[0]?.tempFileURL || null,
        cloudPath,
      }))
    );
}

function resolveImageAsset(task) {
  const g = task?.result?.generation;
  const taskId = task?.id || null;
  if (!g) {
    return Promise.resolve({ url: null, cloudFileId: null, taskId });
  }

  const cloudFileId = g.cloud_file_id || null;
  if (g.image_url) {
    return Promise.resolve({
      url: g.image_url,
      cloudFileId,
      taskId,
    });
  }
  if (g.remote_url) {
    return Promise.resolve({
      url: g.remote_url,
      cloudFileId,
      taskId,
    });
  }
  if (cloudFileId) {
    return wx.cloud
      .getTempFileURL({ fileList: [{ fileID: cloudFileId, maxAge: 86400 }] })
      .then((res) => ({
        url: res.fileList?.[0]?.tempFileURL || null,
        cloudFileId,
        taskId,
      }));
  }
  return Promise.resolve({ url: null, cloudFileId: null, taskId });
}

function resolveImageUrl(task) {
  return resolveImageAsset(task).then((asset) => asset.url);
}

function pollTask(taskId, { interval = 4000, timeout = 600000, onProgress } = {}) {
  const start = Date.now();
  let retryStreak = 0;

  return new Promise((resolve, reject) => {
    const tick = () => {
      if (Date.now() - start > timeout) {
        reject(new Error("任务超时（10分钟），请查看云托管运行日志"));
        return;
      }
      callApi(`/api/cloud/tasks/${taskId}`, { timeout: 60000 })
        .then((body) => {
          retryStreak = 0;
          if (onProgress) onProgress(body);
          if (body.status === "done") {
            resolve(body);
            return;
          }
          if (body.status === "failed") {
            reject(new Error(body.error || "生成失败"));
            return;
          }
          if (body.status === "not_found") {
            reject(new Error("任务不存在"));
            return;
          }
          setTimeout(tick, interval);
        })
        .catch((err) => {
          if (isRetryableError(err) && retryStreak < 20) {
            retryStreak += 1;
            console.warn(`[poll] retry ${retryStreak}:`, err.message || err.errMsg);
            setTimeout(tick, interval);
            return;
          }
          reject(new Error(err.errMsg || err.message || "轮询失败"));
        });
    };
    tick();
  });
}

function createCloudTask(payload) {
  return callApi("/api/cloud/tasks", {
    method: "POST",
    data: payload,
    timeout: 60000,
  });
}

function testCloudConnection() {
  console.log("[cloud] test via callContainer");
  return callApi("/api/cloud/health", { timeout: 15000 }).then((body) => {
    console.log("[cloud] health ok:", body);
    return body;
  });
}

module.exports = {
  callApi,
  uploadCloud,
  pollTask,
  createCloudTask,
  testCloudConnection,
  resolveImageUrl,
  resolveImageAsset,
};

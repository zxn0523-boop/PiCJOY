const { callApi } = require("./api");
const { CLOUD_STORAGE_ENV } = require("../config");

function isDevtools() {
  try {
    return wx.getSystemInfoSync().platform === "devtools";
  } catch {
    return false;
  }
}

function ensureAlbumPermission() {
  return new Promise((resolve, reject) => {
    wx.getSetting({
      success: (res) => {
        if (res.authSetting["scope.writePhotosAlbum"]) {
          resolve();
          return;
        }
        wx.authorize({
          scope: "scope.writePhotosAlbum",
          success: () => resolve(),
          fail: () => {
            wx.showModal({
              title: "需要相册权限",
              content: "保存图片需要访问相册，请在设置中开启",
              confirmText: "去设置",
              success: (modal) => {
                if (!modal.confirm) {
                  reject(new Error("已取消保存"));
                  return;
                }
                wx.openSetting({
                  success: (setting) => {
                    if (setting.authSetting["scope.writePhotosAlbum"]) {
                      resolve();
                    } else {
                      reject(new Error("未获得相册权限"));
                    }
                  },
                  fail: () => reject(new Error("打开设置失败")),
                });
              },
            });
          },
        });
      },
      fail: () => reject(new Error("无法读取权限状态")),
    });
  });
}

function trySequentially(steps) {
  const errors = [];
  const run = (index) => {
    if (index >= steps.length) {
      const primary =
        errors.find((e) => !/url not in domain/i.test(e.message || "")) ||
        errors[0];
      return Promise.reject(primary || new Error("无法获取图片"));
    }
    return steps[index]().catch((err) => {
      errors.push(err);
      console.warn("[save-image] fallback:", err.message || err);
      return run(index + 1);
    });
  };
  return run(0);
}

function cloudDownloadToTemp(fileID) {
  return new Promise((resolve, reject) => {
    wx.cloud.downloadFile({
      fileID,
      success: (res) => {
        if (res.statusCode === 200 && res.tempFilePath) {
          resolve(res.tempFilePath);
          return;
        }
        reject(new Error(`云存储下载失败 HTTP ${res.statusCode || "?"}`));
      },
      fail: (err) => reject(new Error(err.errMsg || "云存储下载失败")),
    });
  });
}

function parseCallFunctionError(err) {
  const msg = `${err.errMsg || ""} ${err.message || ""}`;
  if (/FUNCTION_NOT_FOUND|501000|could not be found/i.test(msg)) {
    return new Error("云函数 cacheRemoteImage 未部署");
  }
  if (/504002|functions execute fail/i.test(msg)) {
    return new Error(
      "云函数执行失败(-504002)，请在云开发控制台查看 cacheRemoteImage 日志"
    );
  }
  return err;
}

function callCacheRemoteImage(data) {
  return wx.cloud
    .callFunction({
      name: "cacheRemoteImage",
      data,
      config: { env: CLOUD_STORAGE_ENV },
    })
    .then((res) => {
      const body = res.result || {};
      if (!body.ok || !body.fileID) {
        throw new Error(body.error || "云函数未返回 fileID");
      }
      return cloudDownloadToTemp(body.fileID);
    })
    .catch((err) => {
      throw parseCallFunctionError(err);
    });
}

function fetchViaCloudFn({ url, cloudFileId }) {
  if (cloudFileId) {
    return cloudDownloadToTemp(cloudFileId);
  }
  if (url) {
    return callCacheRemoteImage({ url });
  }
  return Promise.reject(new Error("没有可保存的图片地址"));
}

function taskImageToTemp(taskId) {
  return callApi(`/api/cloud/tasks/${taskId}/image-data`, {
    timeout: 120000,
  }).then(async (data) => {
    if (data?.base64) {
      const ext = (data.mime || "image/png").includes("jpeg") ? "jpg" : "png";
      const path = `${wx.env.USER_DATA_PATH}/render_${Date.now()}.${ext}`;
      await new Promise((resolve, reject) => {
        wx.getFileSystemManager().writeFile({
          filePath: path,
          data: data.base64,
          encoding: "base64",
          success: resolve,
          fail: (err) => reject(new Error(err.errMsg || "写入临时文件失败")),
        });
      });
      return path;
    }
    const detail = String(data?.detail || "");
    if (/<!DOCTYPE|<html/i.test(detail)) {
      throw new Error("云托管未部署 image-data 接口");
    }
    throw new Error(detail || "未获取到图片数据");
  });
}

function httpDownloadToTemp(url) {
  return new Promise((resolve, reject) => {
    wx.downloadFile({
      url,
      success: (res) => {
        if (res.statusCode === 200 && res.tempFilePath) {
          resolve(res.tempFilePath);
          return;
        }
        reject(new Error(`下载图片失败 HTTP ${res.statusCode || "?"}`));
      },
      fail: (err) => reject(new Error(err.errMsg || "下载图片失败")),
    });
  });
}

function resolveLocalPath({ url, cloudFileId, taskId }) {
  const steps = [() => fetchViaCloudFn({ url, cloudFileId })];

  if (taskId) {
    steps.push(() => taskImageToTemp(taskId));
  }
  if (isDevtools() && url) {
    steps.push(() => httpDownloadToTemp(url));
  }

  return trySequentially(steps);
}

/**
 * @param {string | { url?: string, cloudFileId?: string, taskId?: string }} source
 */
function saveImageToAlbum(source) {
  const opts = typeof source === "string" ? { url: source } : source || {};
  if (!opts.url && !opts.cloudFileId && !opts.taskId) {
    return Promise.reject(new Error("没有可保存的图片"));
  }

  if (!wx.cloud) {
    return Promise.reject(new Error("当前基础库不支持云开发"));
  }

  return ensureAlbumPermission()
    .then(() => {
      if (!CLOUD_STORAGE_ENV) {
        throw new Error("未配置 CLOUD_STORAGE_ENV");
      }
      return resolveLocalPath(opts);
    })
    .then(
      (filePath) =>
        new Promise((resolve, reject) => {
          wx.saveImageToPhotosAlbum({
            filePath,
            success: () => resolve(),
            fail: (err) => reject(new Error(err.errMsg || "保存到相册失败")),
          });
        })
    );
}

module.exports = { saveImageToAlbum };

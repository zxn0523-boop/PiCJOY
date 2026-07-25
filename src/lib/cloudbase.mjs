import tcb from "@cloudbase/node-sdk";

let app;

export function isCloudEnv() {
  return Boolean(process.env.TCB_ENV);
}

export function useManualTcbKeys() {
  return process.env.USE_TCB_MANUAL_KEYS === "1";
}

export function getCloudApp() {
  if (!isCloudEnv()) return null;
  if (!app) {
    const opts = { env: process.env.TCB_ENV };

    // 云托管部署：默认用平台注入的临时密钥，不要传 SecretId/SecretKey
    // 手动密钥填错会导致 SIGN_PARAM_INVALID
    if (useManualTcbKeys()) {
      const secretId = process.env.TCB_SECRET_ID;
      const secretKey = process.env.TCB_SECRET_KEY;
      if (!secretId || !secretKey) {
        throw new Error(
          "USE_TCB_MANUAL_KEYS=1 但未配置 TCB_SECRET_ID / TCB_SECRET_KEY"
        );
      }
      opts.secretId = secretId;
      opts.secretKey = secretKey;
    }

    app = tcb.init(opts);
  }
  return app;
}

export async function downloadCloudFile(fileID) {
  const cloud = getCloudApp();
  if (!cloud) {
    throw new Error("未配置云开发环境（TCB_ENV）");
  }
  try {
    const { fileContent } = await cloud.downloadFile({ fileID });
    if (!fileContent?.length) {
      throw new Error(`云存储文件为空：${fileID}`);
    }
    return fileContent;
  } catch (err) {
    const msg = err?.message || String(err);
    if (/SIGN_PARAM_INVALID|not authorized/i.test(msg)) {
      throw new Error(
        "云存储签名失败：请删除云托管环境变量中的 TCB_SECRET_ID/TCB_SECRET_KEY，" +
          "确认 TCB_ENV=<your-cloudbase-env-id>（与小程序上传环境一致）后重新发布"
      );
    }
    throw err;
  }
}

export async function uploadResultImage(buffer, cloudPath) {
  const cloud = getCloudApp();
  if (!cloud) return null;

  const upload = await cloud.uploadFile({
    cloudPath,
    fileContent: buffer,
  });

  const fileID = upload?.fileID;
  if (!fileID) return null;

  const { fileList } = await cloud.getTempFileURL({
    fileList: [{ fileID, maxAge: 86400 }],
  });

  return {
    file_id: fileID,
    temp_url: fileList?.[0]?.tempFileURL || null,
  };
}

export function openIdFromRequest(req) {
  return (
    req.headers["x-wx-openid"] ||
    req.headers["x-wx-from-openid"] ||
    (req.headers["x-wx-source"] === "wx_devtools" ? "devtools" : null)
  );
}

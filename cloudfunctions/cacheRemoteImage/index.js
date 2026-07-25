// Cache a remote generated image into the current CloudBase environment.
const cloud = require("wx-server-sdk");
const http = require("http");
const https = require("https");
const { resolve: urlResolve } = require("url");

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

function resolveRedirect(location, base) {
  if (!location) return base;
  if (/^https?:\/\//i.test(location)) return location;
  return urlResolve(base, location);
}

function fetchUrlBuffer(url, redirects = 0) {
  if (redirects > 5) {
    return Promise.reject(new Error("重定向次数过多"));
  }

  return new Promise((resolve, reject) => {
    const lib = /^https:/i.test(url) ? https : http;
    const req = lib.get(url, { timeout: 60_000 }, (res) => {
      const code = res.statusCode || 0;
      if (code >= 300 && code < 400 && res.headers.location) {
        const next = resolveRedirect(res.headers.location, url);
        res.resume();
        fetchUrlBuffer(next, redirects + 1).then(resolve).catch(reject);
        return;
      }
      if (code !== 200) {
        res.resume();
        reject(new Error(`拉取图片失败 HTTP ${code}`));
        return;
      }
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        resolve({
          buffer: Buffer.concat(chunks),
          mime: res.headers["content-type"] || "image/png",
        });
      });
      res.on("error", reject);
    });
    req.on("timeout", () => {
      req.destroy(new Error("拉取图片超时"));
    });
    req.on("error", reject);
  });
}

exports.main = async (event) => {
  const url = String(event?.url || "").trim();
  const fileID = String(event?.fileID || "").trim();

  try {
    let buf;
    let mime = "image/png";

    if (fileID) {
      const res = await cloud.downloadFile({ fileID });
      buf = res.fileContent;
      if (!buf?.length) {
        return { ok: false, error: "云存储文件为空" };
      }
    } else if (url && /^https?:\/\//i.test(url)) {
      const fetched = await fetchUrlBuffer(url);
      buf = fetched.buffer;
      mime = fetched.mime;
      if (!buf.length) {
        return { ok: false, error: "图片内容为空" };
      }
    } else {
      return { ok: false, error: "需要 url 或 fileID" };
    }

    const ext =
      mime.includes("jpeg") || mime.includes("jpg") ? "jpg" : "png";
    const upload = await cloud.uploadFile({
      cloudPath: `results/cache/${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`,
      fileContent: buf,
    });

    if (!upload?.fileID) {
      return { ok: false, error: "上传到云存储失败" };
    }

    return { ok: true, fileID: upload.fileID };
  } catch (err) {
    console.error("[cacheRemoteImage]", err);
    return { ok: false, error: err.message || String(err) };
  }
};

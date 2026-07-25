import { downloadCloudFile } from "../lib/cloudbase.mjs";
import { mimeFromBuffer } from "../lib/image.mjs";

export async function urlToUpload(url, label = "image") {
  const resp = await fetch(url, { signal: AbortSignal.timeout(90_000) });
  if (!resp.ok) {
    throw new Error(`下载图片失败 HTTP ${resp.status}`);
  }
  const buffer = Buffer.from(await resp.arrayBuffer());
  if (!buffer.length) {
    throw new Error(`图片为空：${label}`);
  }
  const mimetype =
    resp.headers.get("content-type")?.split(";")[0]?.trim() ||
    mimeFromBuffer(buffer);
  return {
    buffer,
    mimetype,
    originalname: `${label}.${mimetype.split("/")[1] || "jpg"}`,
  };
}

export async function cloudFileToUpload(fileID, label = "image") {
  const buffer = await downloadCloudFile(fileID);
  const mimetype = mimeFromBuffer(buffer);
  return {
    buffer,
    mimetype,
    originalname: `${label}.${mimetype.split("/")[1] || "png"}`,
  };
}

export async function resolveTaskFilesFromUrls(urls) {
  if (!urls?.su) {
    throw new Error("缺少 su_file_url");
  }
  const files = {
    file: await urlToUpload(urls.su, "su"),
  };
  if (urls.mood) {
    files.mood_reference = await urlToUpload(urls.mood, "mood");
  }
  if (urls.facade) {
    files.facade_reference = await urlToUpload(urls.facade, "facade");
  }
  return files;
}

export async function resolveTaskFilesFromIds(ids) {
  if (!ids?.su) {
    throw new Error("缺少 su_file_id");
  }
  const files = {
    file: await cloudFileToUpload(ids.su, "su"),
  };
  if (ids.mood) {
    files.mood_reference = await cloudFileToUpload(ids.mood, "mood");
  }
  if (ids.facade) {
    files.facade_reference = await cloudFileToUpload(ids.facade, "facade");
  }
  return files;
}

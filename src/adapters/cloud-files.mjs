import { downloadCloudFile } from "../lib/cloudbase.mjs";
import { normalizeModelImage } from "../lib/image.mjs";

function normalizedUpload(buffer, declaredMime, label) {
  const normalized = normalizeModelImage(buffer, declaredMime);
  if (normalized.normalized_from) {
    console.info(
      `[image] normalized ${label} from ${normalized.normalized_from} to ${normalized.mimetype}`
    );
  }
  return {
    buffer: normalized.buffer,
    mimetype: normalized.mimetype,
    originalname: `${label}.${normalized.mimetype.split("/")[1] || "jpg"}`,
  };
}

export async function urlToUpload(url, label = "image") {
  const resp = await fetch(url, { signal: AbortSignal.timeout(90_000) });
  if (!resp.ok) {
    throw new Error(`下载图片失败 HTTP ${resp.status}`);
  }
  const buffer = Buffer.from(await resp.arrayBuffer());
  if (!buffer.length) {
    throw new Error(`图片为空：${label}`);
  }
  const declaredMime =
    resp.headers.get("content-type")?.split(";")[0]?.trim() ||
    "";
  return normalizedUpload(buffer, declaredMime, label);
}

export async function cloudFileToUpload(fileID, label = "image") {
  const buffer = await downloadCloudFile(fileID);
  return normalizedUpload(buffer, "", label);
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

async function firstAvailableImage({ url, fileID, label, required }) {
  const errors = [];
  if (url) {
    try {
      return await urlToUpload(url, label);
    } catch (err) {
      errors.push(err?.message || String(err));
    }
  }
  if (fileID) {
    try {
      return await cloudFileToUpload(fileID, label);
    } catch (err) {
      errors.push(err?.message || String(err));
    }
  }
  if (required) {
    const detail = errors.length ? `：${errors.join("；")}` : "";
    throw new Error(`无法读取${label}${detail}`);
  }
  if (errors.length) {
    console.warn(`跳过可选的${label}: ${errors.join("；")}`);
  }
  return null;
}

export async function resolveRefinementFiles(sources) {
  const previous = await firstAvailableImage({
    url: sources?.previous_url,
    fileID: sources?.previous_file_id,
    label: "上一版成图",
    required: true,
  });
  const original = await firstAvailableImage({
    url: sources?.original_url,
    fileID: sources?.original_file_id,
    label: "原始 SU 截图",
    required: false,
  });
  return { previous, original };
}

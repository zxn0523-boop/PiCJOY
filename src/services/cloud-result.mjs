import { isCloudEnv, uploadResultImage } from "../lib/cloudbase.mjs";

function dataUrlToBuffer(dataUrl) {
  const m = /^data:([^;]+);base64,(.+)$/s.exec(dataUrl || "");
  if (!m) return null;
  return { mime: m[1], buffer: Buffer.from(m[2], "base64") };
}

export async function attachCloudGenerationUrls(result, taskId) {
  if (!result?.generation?.ok) {
    return result;
  }

  const raw = result.generation;
  const generation = { ...raw };

  if (!generation.image_url && generation.remote_url) {
    generation.image_url = generation.remote_url;
  }

  if (isCloudEnv() && raw.data_url) {
    try {
      const parsed = dataUrlToBuffer(raw.data_url);
      if (parsed) {
        const uploaded = await uploadResultImage(
          parsed.buffer,
          `results/${taskId}.${parsed.mime.includes("jpeg") ? "jpg" : "png"}`
        );
        if (uploaded?.temp_url) {
          generation.cloud_file_id = uploaded.file_id;
          generation.image_url = uploaded.temp_url;
        }
      }
    } catch (err) {
      console.warn("cloud upload skip, use remote_url:", err.message);
    }
  }

  delete generation.data_url;
  return { ...result, generation };
}

import {
  wanGenerationUrl,
  WAN_GEN_TIMEOUT_MS,
} from "../config/env.mjs";
import {
  readImageDimensions,
  formatAspectRatio,
} from "../lib/image.mjs";

function effectiveWanGenSize(_wanTarget, wanSize) {
  return { size: wanSize, note: null };
}

function extractWanImageUrl(payload) {
  const choices = payload?.output?.choices;
  if (!Array.isArray(choices)) return null;
  for (const choice of choices) {
    const content = choice?.message?.content;
    if (!Array.isArray(content)) continue;
    for (const item of content) {
      if (item?.image) return item.image;
    }
  }
  return null;
}

export function safeWanError(err) {
  const raw = String(err?.message || err || "万相生图失败");
  if (/format\s+apng\s+is not supported/i.test(raw)) {
    return {
      code: "UNSUPPORTED_APNG",
      message: "输入图片为动态 PNG，暂不支持，请改用普通 JPG 或 PNG 后重试",
    };
  }
  if (/timeout|timed out|aborterror/i.test(raw)) {
    return { code: "WAN_TIMEOUT", message: "生图服务响应超时，请稍后重试" };
  }
  if (/rate.?limit|too many requests|throttl/i.test(raw)) {
    return { code: "WAN_RATE_LIMITED", message: "生图服务当前繁忙，请稍后重试" };
  }
  if (/sensitive|content.?policy|risk|moderation|inappropriate/i.test(raw)) {
    return {
      code: "WAN_CONTENT_REJECTED",
      message: "图片或描述未通过生图服务审核，请调整内容后重试",
    };
  }

  const redacted = raw
    .replace(/https?:\/\/\S+/gi, "[已隐藏图片地址]")
    .slice(0, 240);
  return { code: "WAN_REQUEST_FAILED", message: redacted || "万相生图失败" };
}

export async function callWanImageGeneration({
  apiKey,
  wanTarget,
  wanSize,
  imageBuffer,
  mime,
  prompt,
  baseURL,
  moodReferenceBuffer,
  moodMime,
}) {
  const { size, note } = effectiveWanGenSize(wanTarget, wanSize);
  const suDataUrl = `data:${mime};base64,${imageBuffer.toString("base64")}`;
  const url = wanGenerationUrl(baseURL);

  const content = [];
  const hasMoodRef = moodReferenceBuffer?.length && moodMime;
  if (hasMoodRef) {
    content.push({
      image: `data:${moodMime};base64,${moodReferenceBuffer.toString("base64")}`,
    });
  }
  content.push({ image: suDataUrl });
  content.push({ text: prompt });

  const resp = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: wanTarget,
      input: {
        messages: [{ role: "user", content }],
      },
      parameters: {
        size,
        n: 1,
        watermark: false,
      },
    }),
    signal: AbortSignal.timeout(WAN_GEN_TIMEOUT_MS),
  });

  const raw = await resp.text();
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    throw new Error(`万相返回非 JSON：${raw.slice(0, 200)}`);
  }

  if (!resp.ok || payload.code) {
    const msg =
      payload.message ||
      payload.output?.message ||
      payload.code ||
      `HTTP ${resp.status}`;
    throw new Error(String(msg));
  }

  const remoteUrl = extractWanImageUrl(payload);
  if (!remoteUrl) {
    throw new Error("万相响应中未找到生成图片 URL");
  }

  const imgResp = await fetch(remoteUrl, {
    signal: AbortSignal.timeout(60_000),
  });
  if (!imgResp.ok) {
    throw new Error(`下载生成图片失败：HTTP ${imgResp.status}`);
  }

  const outMime = imgResp.headers.get("content-type") || "image/png";
  const outBuf = Buffer.from(await imgResp.arrayBuffer());
  const inputDimensions = readImageDimensions(imageBuffer, mime);

  return {
    ok: true,
    data_url: `data:${outMime};base64,${outBuf.toString("base64")}`,
    remote_url: remoteUrl,
    output_size: payload.usage?.size || size,
    model: wanTarget,
    size_param: size,
    size_param_requested: wanSize,
    size_param_note: note,
    prompt_used: prompt,
    dual_image: Boolean(hasMoodRef),
    input_dimensions: inputDimensions,
    aspect_ratio: inputDimensions
      ? formatAspectRatio(inputDimensions.width, inputDimensions.height)
      : null,
  };
}

export async function runWanGeneration({
  dashscopeKey,
  wanTarget,
  wanSize,
  suBuffer,
  suMime,
  prompt,
  baseURL,
  refBuffer,
  refMime,
  logLabel,
}) {
  if (!prompt) {
    return { ok: false, error: "未解析到可用于万相的提示词" };
  }
  try {
    console.log(logLabel);
    const result = await callWanImageGeneration({
      apiKey: dashscopeKey,
      wanTarget,
      wanSize,
      imageBuffer: suBuffer,
      mime: suMime,
      prompt,
      baseURL,
      moodReferenceBuffer: refBuffer,
      moodMime: refMime,
    });
    console.log(`Wan image: ${result.output_size || result.size_param}`);
    return result;
  } catch (err) {
    const safe = safeWanError(err);
    console.error(`Wan generation error [${safe.code}]:`, safe.message);
    return {
      ok: false,
      error: safe.message,
      error_code: safe.code,
      prompt_used: prompt,
    };
  }
}

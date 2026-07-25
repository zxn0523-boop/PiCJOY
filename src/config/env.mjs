import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");

dotenv.config({ path: path.join(ROOT, "apikey.env") });

export const ROOT_DIR = ROOT;
export const DASHSCOPE_BASE_URL =
  "https://dashscope.aliyuncs.com/compatible-mode/v1";
export const SILICONFLOW_BASE_URL = "https://api.siliconflow.cn/v1";
export const WAN_GENERATION_PATH =
  "/api/v1/services/aigc/multimodal-generation/generation";
export const WAN_GEN_TIMEOUT_MS = 180_000;
export const PORT = Number(process.env.PORT) || 8765;

const MODEL_ALIASES = {
  "qwen3.6-plus": "qwen3.6-plus",
  "Qwen3.6-Plus": "qwen3.6-plus",
  "Qwen/Qwen3.6-Plus": "qwen3.6-plus",
};

export function resolveApiConfig() {
  const apiKey = (
    process.env.SILICON_API_KEY ||
    process.env.DASHSCOPE_API_KEY ||
    ""
  ).trim();

  const modelRaw = (
    process.env.SILICON_MODEL ||
    process.env.MODEL ||
    "qwen3.6-plus"
  ).trim();
  const model = MODEL_ALIASES[modelRaw] || modelRaw;

  let baseURL = (
    process.env.SILICON_BASE_URL ||
    process.env.DASHSCOPE_BASE_URL ||
    process.env.OPENAI_BASE_URL ||
    ""
  ).trim();

  if (!baseURL) {
    const dashScopeStyle =
      !model.includes("/") || /^qwen3\./i.test(model);
    baseURL = dashScopeStyle ? DASHSCOPE_BASE_URL : SILICONFLOW_BASE_URL;
  }

  return { apiKey, model, baseURL };
}

export function resolveDashscopeApiKey() {
  return (
    process.env.SILICON_API_KEY ||
    process.env.DASHSCOPE_API_KEY ||
    ""
  ).trim();
}

export function wanGenerationUrl(baseURL) {
  if (process.env.DASHSCOPE_WAN_URL) {
    return process.env.DASHSCOPE_WAN_URL.trim();
  }
  if (baseURL.includes("dashscope-intl")) {
    return `https://dashscope-intl.aliyuncs.com${WAN_GENERATION_PATH}`;
  }
  if (baseURL.includes("dashscope-us")) {
    return `https://dashscope-us.aliyuncs.com${WAN_GENERATION_PATH}`;
  }
  return `https://dashscope.aliyuncs.com${WAN_GENERATION_PATH}`;
}

export function getApiKeysOrThrow() {
  const vision = resolveApiConfig();
  const dashscopeKey = resolveDashscopeApiKey();
  if (!vision.apiKey) {
    throw new Error("apikey.env 中缺少 SILICON_API_KEY");
  }
  if (!dashscopeKey) {
    throw new Error("apikey.env 中缺少百炼 API Key");
  }
  return { ...vision, dashscopeKey };
}

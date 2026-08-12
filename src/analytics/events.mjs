import crypto from "node:crypto";

export const TEST_EVENT_NAMES = new Set([
  "test_started",
  "page_view",
  "image_selected",
  "generation_submitted",
  "generation_created",
  "generation_succeeded",
  "generation_failed",
  "refinement_opened",
  "refinement_submitted",
  "refinement_succeeded",
  "refinement_failed",
  "image_preview_loaded",
  "image_preview_failed",
  "result_rated",
  "result_issue_selected",
  "result_issue_toggled",
  "image_save_succeeded",
  "image_save_failed",
]);

export const RESULT_ISSUES = new Set([
  "structure",
  "material",
  "lighting",
  "landscape",
  "composition",
  "clarity",
  "style",
  "object_position",
  "preservation",
  "artifacts",
  "too_slow",
  "unclear_operation",
  "other",
]);

const RATING_OUTCOMES = new Set(["usable", "needs_adjustment", "unusable"]);

const MODES = new Set(["model-render", "facade-transfer", "history", "home"]);
const PROPERTY_RULES = {
  page: "string",
  asset_type: "string",
  wan_target: "string",
  wan_size: "string",
  atmosphere: "string",
  scene_figures: "boolean",
  has_mood_reference: "boolean",
  rating: "rating",
  previous_rating: "rating",
  rating_outcome: "outcome",
  issue_category: "issue",
  issue_categories: "issues",
  issue_selected: "boolean",
  refinement_category: "issue",
  revision_no: "integer",
  duration_ms: "integer",
  feedback_length: "integer",
  revision_prompt: "prompt",
  error_stage: "string",
  error_code: "string",
  error_summary: "string",
  has_cloud_file: "boolean",
  url_host: "string",
};

function cleanString(value, max = 80) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function cleanId(value, max = 80) {
  const text = cleanString(value, max);
  return /^[A-Za-z0-9._:-]+$/.test(text) ? text : "";
}

export function normalizeTesterCode(value) {
  const code = cleanString(value, 16).toUpperCase();
  return /^[A-Z0-9][A-Z0-9_-]{1,15}$/.test(code) ? code : "";
}

function normalizeProperties(input) {
  const source = input && typeof input === "object" && !Array.isArray(input)
    ? input
    : {};
  const output = {};

  for (const [key, type] of Object.entries(PROPERTY_RULES)) {
    const value = source[key];
    if (value === undefined || value === null) continue;

    if (type === "boolean" && typeof value === "boolean") output[key] = value;
    if (type === "string") {
      const max = key === "error_summary" ? 160 : 80;
      const text = cleanString(value, max);
      if (text) output[key] = text;
    }
    if (type === "integer" && Number.isFinite(Number(value))) {
      output[key] = Math.max(0, Math.round(Number(value)));
    }
    if (type === "rating") {
      const rating = Number(value);
      if (Number.isInteger(rating) && rating >= 1 && rating <= 5) {
        output[key] = rating;
      }
    }
    if (type === "issue" && RESULT_ISSUES.has(value)) output[key] = value;
    if (type === "issues" && Array.isArray(value)) {
      output[key] = [...new Set(value.filter((item) => RESULT_ISSUES.has(item)))].slice(0, 10);
    }
    if (type === "outcome" && RATING_OUTCOMES.has(value)) output[key] = value;
    if (type === "prompt") {
      const text = cleanString(value, 500);
      if (text) output[key] = text;
    }
  }

  return output;
}

export function normalizeTestEvent(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("测试事件格式无效");
  }

  const eventId = cleanId(input.event_id, 96);
  const eventName = cleanString(input.event_name, 40);
  const testerCode = normalizeTesterCode(input.tester_code);
  const sessionId = cleanId(input.session_id, 96);
  const runId = cleanId(input.test_run_id, 64);
  const taskId = input.task_id ? cleanId(input.task_id, 96) : null;
  const rootTaskId = input.root_task_id ? cleanId(input.root_task_id, 96) : null;
  const attemptId = input.attempt_id ? cleanId(input.attempt_id, 96) : null;
  const mode = cleanString(input.mode, 32);
  const clientTime = Number(input.client_time);

  if (!eventId) throw new Error("缺少有效 event_id");
  if (!TEST_EVENT_NAMES.has(eventName)) throw new Error("不支持的测试事件");
  if (!testerCode) throw new Error("测试编号格式无效");
  if (!sessionId || !runId) throw new Error("缺少测试会话信息");
  if (input.task_id && !taskId) throw new Error("task_id 格式无效");
  if (input.attempt_id && !attemptId) throw new Error("attempt_id 格式无效");
  if (mode && !MODES.has(mode)) throw new Error("测试事件 mode 无效");

  return {
    event_id: eventId,
    event_name: eventName,
    tester_code: testerCode,
    session_id: sessionId,
    test_run_id: runId,
    task_id: taskId,
    root_task_id: rootTaskId,
    attempt_id: attemptId,
    mode: mode || null,
    client_time: Number.isFinite(clientTime) && clientTime > 0
      ? Math.round(clientTime)
      : null,
    properties: normalizeProperties(input.properties),
  };
}

export function anonymousActorId(openid) {
  if (!openid) return null;
  const salt = process.env.ANALYTICS_HASH_SALT || process.env.TCB_ENV || "picjoy";
  return crypto.createHash("sha256").update(`${salt}:${openid}`).digest("hex").slice(0, 24);
}

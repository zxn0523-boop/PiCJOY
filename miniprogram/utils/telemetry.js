const { callApi } = require("./api");
const { TEST_RUN_ID = "picjoy-pilot-v1" } = require("../config");

const IDENTITY_KEY = "picjoy_test_identity_v1";
const QUEUE_KEY = "picjoy_test_events_v1";
const MAX_QUEUE_SIZE = 100;
let flushPromise = null;
let flushTimer = null;

function makeId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeTesterCode(value) {
  const code = String(value || "").trim().toUpperCase().slice(0, 16);
  return /^[A-Z0-9][A-Z0-9_-]{1,15}$/.test(code) ? code : "";
}

function readStorage(key, fallback) {
  try {
    return wx.getStorageSync(key) || fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    wx.setStorageSync(key, value);
    return true;
  } catch (err) {
    console.warn(`[telemetry] local write failed: ${key}`, err);
    return false;
  }
}

function getTestIdentity() {
  const stored = readStorage(IDENTITY_KEY, null);
  const testerCode = normalizeTesterCode(stored?.tester_code);
  if (!testerCode || !stored?.session_id) return null;
  return {
    tester_code: testerCode,
    session_id: stored.session_id,
    test_run_id: TEST_RUN_ID,
  };
}

function setTesterCode(value) {
  const testerCode = normalizeTesterCode(value);
  if (!testerCode) throw new Error("请输入 2–16 位测试编号，如 T01");

  const previous = getTestIdentity();
  const identity = {
    tester_code: testerCode,
    session_id: previous?.tester_code === testerCode
      ? previous.session_id
      : makeId("session"),
    test_run_id: TEST_RUN_ID,
  };
  if (!writeStorage(IDENTITY_KEY, identity)) {
    throw new Error("测试编号保存失败，请重试");
  }
  trackEvent("test_started", { mode: "home", properties: { page: "index" } });
  return identity;
}

function readQueue() {
  const queue = readStorage(QUEUE_KEY, []);
  return Array.isArray(queue) ? queue : [];
}

function scheduleFlush(delay = 800) {
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushEvents();
  }, delay);
}

function trackEvent(eventName, details = {}) {
  const identity = getTestIdentity();
  if (!identity) return null;

  const event = {
    event_id: makeId("evt"),
    event_name: eventName,
    client_time: Date.now(),
    ...identity,
    task_id: details.taskId || null,
    root_task_id: details.rootTaskId || null,
    attempt_id: details.attemptId || null,
    mode: details.mode || null,
    properties: details.properties || {},
  };
  const queue = readQueue();
  queue.push(event);
  writeStorage(QUEUE_KEY, queue.slice(-MAX_QUEUE_SIZE));
  scheduleFlush();
  return event.event_id;
}

function flushEvents() {
  if (flushPromise) return flushPromise;
  const batch = readQueue().slice(0, 25);
  if (!batch.length) return Promise.resolve({ accepted: 0 });

  const ids = new Set(batch.map((event) => event.event_id));
  flushPromise = Promise.resolve()
    .then(() => callApi("/api/cloud/test-events", {
      method: "POST",
      data: { events: batch },
      timeout: 30000,
    }))
    .then((result) => {
      const remaining = readQueue().filter((event) => !ids.has(event.event_id));
      writeStorage(QUEUE_KEY, remaining);
      if (remaining.length) scheduleFlush(100);
      return result;
    })
    .catch((err) => {
      if ([400, 403, 413].includes(err?.statusCode)) {
        const remaining = readQueue().filter((event) => !ids.has(event.event_id));
        writeStorage(QUEUE_KEY, remaining);
        console.error("[telemetry] invalid batch dropped:", err?.message || err);
        if (remaining.length) scheduleFlush(100);
        return { accepted: 0, dropped: batch.length };
      }
      console.warn("[telemetry] upload deferred:", err?.message || err?.errMsg || err);
      return { accepted: 0, deferred: true };
    })
    .finally(() => {
      flushPromise = null;
    });
  return flushPromise;
}

function createAttemptId() {
  return makeId("attempt");
}

const RESULT_ISSUES = [
  { id: "structure", label: "建筑结构" },
  { id: "material", label: "材质/颜色" },
  { id: "object_position", label: "物体位置" },
  { id: "preservation", label: "原图保留不足" },
  { id: "lighting", label: "光影/氛围" },
  { id: "artifacts", label: "细节失真" },
  { id: "style", label: "风格不符" },
  { id: "too_slow", label: "生成太慢" },
  { id: "unclear_operation", label: "操作不清楚" },
  { id: "other", label: "其他" },
];

module.exports = {
  RESULT_ISSUES,
  createAttemptId,
  flushEvents,
  getTestIdentity,
  normalizeTesterCode,
  setTesterCode,
  trackEvent,
};

import test from "node:test";
import assert from "node:assert/strict";

import {
  anonymousActorId,
  normalizeTesterCode,
  normalizeTestEvent,
} from "../src/analytics/events.mjs";

function validEvent(overrides = {}) {
  return {
    event_id: "evt_100_abc",
    event_name: "result_rated",
    tester_code: "t01",
    session_id: "session_100_abc",
    test_run_id: "picjoy-pilot-v1",
    task_id: "task_100_1",
    root_task_id: "task_100_1",
    attempt_id: "attempt_100_abc",
    mode: "model-render",
    client_time: 100,
    properties: {
      rating: 4,
      revision_no: 0,
      error_summary: "x".repeat(300),
      unexpected_secret: "must not persist",
    },
    ...overrides,
  };
}

test("normalizes a whitelisted anonymous test event", () => {
  const event = normalizeTestEvent(validEvent());
  assert.equal(event.tester_code, "T01");
  assert.equal(event.properties.rating, 4);
  assert.equal(event.properties.revision_no, 0);
  assert.equal(event.properties.error_summary.length, 160);
  assert.equal(event.properties.unexpected_secret, undefined);
});

test("rejects unknown event names and invalid tester codes", () => {
  assert.throws(
    () => normalizeTestEvent(validEvent({ event_name: "arbitrary_write" })),
    /不支持/
  );
  assert.throws(
    () => normalizeTestEvent(validEvent({ tester_code: "真实姓名 张三" })),
    /测试编号/
  );
  assert.equal(normalizeTesterCode(" t-02 "), "T-02");
});

test("rejects invalid ratings and issue categories instead of persisting them", () => {
  const event = normalizeTestEvent(validEvent({
    properties: { rating: 9, issue_category: "private-note" },
  }));
  assert.deepEqual(event.properties, {});
});

test("creates deterministic pseudonymous actor ids", () => {
  const first = anonymousActorId("openid-a");
  const second = anonymousActorId("openid-a");
  assert.equal(first, second);
  assert.equal(first.length, 24);
  assert.notEqual(first, anonymousActorId("openid-b"));
});

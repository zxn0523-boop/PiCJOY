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

test("keeps structured rating reasons and a bounded revision prompt", () => {
  const event = normalizeTestEvent(validEvent({
    event_name: "refinement_submitted",
    properties: {
      previous_rating: 3,
      rating_outcome: "needs_adjustment",
      issue_categories: ["material", "preservation", "private-note", "material"],
      revision_prompt: "将木饰面改成浅灰色石材" + "x".repeat(600),
      issue_selected: true,
    },
  }));
  assert.equal(event.properties.previous_rating, 3);
  assert.equal(event.properties.rating_outcome, "needs_adjustment");
  assert.deepEqual(event.properties.issue_categories, ["material", "preservation"]);
  assert.equal(event.properties.revision_prompt.length, 500);
  assert.equal(event.properties.issue_selected, true);
});

test("keeps bounded non-sensitive image preview diagnostics", () => {
  const event = normalizeTestEvent(validEvent({
    event_name: "image_preview_failed",
    properties: {
      revision_no: 2,
      has_cloud_file: true,
      url_host: "example.tcb.qcloud.la",
      error_stage: "image_component",
      error_summary: "Failed to load [url]",
      full_url: "https://example.test/image.png?signature=secret",
    },
  }));
  assert.equal(event.properties.revision_no, 2);
  assert.equal(event.properties.has_cloud_file, true);
  assert.equal(event.properties.url_host, "example.tcb.qcloud.la");
  assert.equal(event.properties.error_stage, "image_component");
  assert.equal(event.properties.full_url, undefined);
});

test("creates deterministic pseudonymous actor ids", () => {
  const first = anonymousActorId("openid-a");
  const second = anonymousActorId("openid-a");
  assert.equal(first, second);
  assert.equal(first.length, 24);
  assert.notEqual(first, anonymousActorId("openid-b"));
});

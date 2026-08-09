import test from "node:test";
import assert from "node:assert/strict";

import {
  apngToStaticPng,
  isAnimatedPng,
  mimeFromBuffer,
  normalizeModelImage,
} from "../src/lib/image.mjs";
import { safeWanError } from "../src/services/wan.mjs";
import { prepareTaskUpdate } from "../src/tasks/cloud-db.mjs";
import {
  assertGenerationSucceeded,
  createTaskMetrics,
} from "../src/tasks/runner.mjs";

const PNG_SIGNATURE = Buffer.from("89504e470d0a1a0a", "hex");

function pngChunk(type, data = Buffer.alloc(0)) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  return Buffer.concat([
    length,
    Buffer.from(type, "ascii"),
    data,
    Buffer.alloc(4),
  ]);
}

function syntheticApng() {
  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk("IHDR", Buffer.alloc(13)),
    pngChunk("acTL", Buffer.alloc(8)),
    pngChunk("fcTL", Buffer.alloc(26)),
    pngChunk("IDAT", Buffer.from([1, 2, 3])),
    pngChunk("fdAT", Buffer.from([0, 0, 0, 1, 4, 5, 6])),
    pngChunk("IEND"),
  ]);
}

test("normalizes APNG to its static PNG default image", () => {
  const input = syntheticApng();
  assert.equal(isAnimatedPng(input), true);

  const normalized = normalizeModelImage(input, "image/apng");
  assert.equal(normalized.mimetype, "image/png");
  assert.equal(normalized.normalized_from, "image/apng");
  assert.equal(isAnimatedPng(normalized.buffer), false);
  assert.equal(mimeFromBuffer(normalized.buffer), "image/png");
  assert.doesNotMatch(normalized.buffer.toString("latin1"), /acTL|fcTL|fdAT/);
  assert.deepEqual(normalized.buffer, apngToStaticPng(input));
});

test("detects supported image bytes instead of trusting the file extension", () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xdb]);
  const normalized = normalizeModelImage(jpeg, "image/apng");
  assert.equal(normalized.mimetype, "image/jpeg");
  assert.equal(normalized.normalized_from, null);

  assert.throws(
    () => normalizeModelImage(Buffer.from("GIF89a"), "image/gif"),
    /GIF 动图暂不支持/
  );
});

test("redacts signed image URLs and maps known Wan failures", () => {
  const apng = safeWanError(
    new Error("Image https://example.com/a?Signature=secret format apng is not supported")
  );
  assert.equal(apng.code, "UNSUPPORTED_APNG");
  assert.doesNotMatch(apng.message, /https|secret/);

  const generic = safeWanError(
    new Error("failed at https://example.com/a?Signature=secret&Expires=1")
  );
  assert.equal(generic.code, "WAN_REQUEST_FAILED");
  assert.doesNotMatch(generic.message, /https|Signature|secret/);
});

test("replaces the nullable CloudBase result field atomically", () => {
  const marker = Symbol("set");
  const db = {
    command: {
      set(value) {
        return { marker, value };
      },
    },
  };
  const result = { atmosphere_label: "夜景", generation: { ok: true } };
  const metrics = { schema_version: 1, generation_ms: 1234 };
  const update = prepareTaskUpdate(db, {
    status: "done",
    result,
    metrics,
    keys: "must-not-persist",
    files: "must-not-persist",
  });

  assert.equal(update.status, "done");
  assert.equal(update.result.marker, marker);
  assert.equal(update.result.value, result);
  assert.equal(update.metrics.marker, marker);
  assert.equal(update.metrics.value, metrics);
  assert.equal(update.keys, undefined);
  assert.equal(update.files, undefined);
});

test("measures task phases without adding network or database operations", () => {
  let current = 1_000;
  const timing = createTaskMetrics(() => current);

  current += 5;
  timing.enter("prepare");
  current += 10;
  timing.enter("analyzing");
  current += 20;
  timing.enter("generating");
  current += 40;
  timing.enter("result_transfer");
  current += 5;

  assert.deepEqual(timing.finish(), {
    schema_version: 1,
    prepare_ms: 10,
    analysis_ms: 20,
    generation_ms: 40,
    result_transfer_ms: 5,
    server_total_ms: 80,
    overhead_ms: 5,
  });
});

test("keeps concurrent and failed task timing isolated", () => {
  let firstNow = 0;
  let secondNow = 100;
  const first = createTaskMetrics(() => firstNow);
  const second = createTaskMetrics(() => secondNow);

  first.enter("prepare");
  firstNow = 12;
  second.enter("generating");
  secondNow = 130;

  assert.deepEqual(first.finish(), {
    schema_version: 1,
    prepare_ms: 12,
    server_total_ms: 12,
    overhead_ms: 0,
  });
  assert.deepEqual(second.finish(), {
    schema_version: 1,
    generation_ms: 30,
    server_total_ms: 30,
    overhead_ms: 0,
  });
});

test("does not accept a completed task without a generated image", () => {
  assert.throws(
    () =>
      assertGenerationSucceeded({
        generation: {
          ok: false,
          error: "输入格式不受支持",
          error_code: "UNSUPPORTED_IMAGE_FORMAT",
        },
      }),
    /输入格式不受支持/
  );

  assert.doesNotThrow(() =>
    assertGenerationSucceeded({
      generation: { ok: true, remote_url: "https://example.com/result.png" },
    })
  );
});

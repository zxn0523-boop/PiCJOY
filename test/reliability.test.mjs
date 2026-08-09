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
import { assertGenerationSucceeded } from "../src/tasks/runner.mjs";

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
  const update = prepareTaskUpdate(db, {
    status: "done",
    result,
    keys: "must-not-persist",
    files: "must-not-persist",
  });

  assert.equal(update.status, "done");
  assert.equal(update.result.marker, marker);
  assert.equal(update.result.value, result);
  assert.equal(update.keys, undefined);
  assert.equal(update.files, undefined);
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

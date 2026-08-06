import test from "node:test";
import assert from "node:assert/strict";

import {
  buildRefinementPrompt,
  normalizeRefinementCategory,
  normalizeRefinementFeedback,
} from "../src/services/prompts/refinement.mjs";
import { taskPublicView } from "../src/tasks/store.mjs";
import { callWanImageGeneration } from "../src/services/wan.mjs";

test("normalizes refinement feedback and category", () => {
  assert.equal(
    normalizeRefinementFeedback("  保持结构\n  改成浅色石材  "),
    "保持结构 改成浅色石材"
  );
  assert.equal(normalizeRefinementCategory("LIGHTING"), "lighting");
  assert.equal(normalizeRefinementCategory("unknown"), "other");
});

test("builds a two-image edit prompt with explicit preservation constraints", () => {
  const prompt = buildRefinementPrompt({
    feedback: "减少人物，增强傍晚暖光",
    category: "lighting",
    previousPrompt: "现代建筑，写实建筑摄影",
    hasOriginalReference: true,
  });

  assert.match(prompt, /图1是原始 SketchUp/);
  assert.match(prompt, /图2是上一版效果图/);
  assert.match(prompt, /减少人物，增强傍晚暖光/);
  assert.match(prompt, /未提及区域/);
  assert.match(prompt, /不得擅自增加、删除或重构建筑体块/);
  assert.match(prompt, /现代建筑，写实建筑摄影/);
});

test("builds a single-image edit prompt when the original input is unavailable", () => {
  const prompt = buildRefinementPrompt({
    feedback: "幕墙改为浅色石材",
    category: "material",
    previousPrompt: "",
    hasOriginalReference: false,
  });

  assert.match(prompt, /^图1是上一版效果图/);
  assert.doesNotMatch(prompt, /图2是上一版效果图/);
});

test("public task view exposes revision lineage but not internal prompt or sources", () => {
  const view = taskPublicView({
    id: "task_child",
    mode: "model-render",
    status: "done",
    phase: "done",
    wan_target: "wan2.7-image",
    wan_size: "1K",
    task_type: "refinement",
    parent_task_id: "task_parent",
    root_task_id: "task_root",
    revision_no: 2,
    refinement_feedback: "增强暖光",
    refinement_category: "lighting",
    refinement_sources: { previous_url: "https://internal.example/image" },
    previous_prompt: "internal prompt",
    createdAt: 1,
    updatedAt: 2,
    result: {
      mode: "refinement",
      generation: {
        ok: true,
        image_url: "https://example.com/result.png",
        prompt_used: "secret internal prompt",
      },
    },
  });

  assert.equal(view.task_type, "refinement");
  assert.equal(view.parent_task_id, "task_parent");
  assert.equal(view.revision_no, 2);
  assert.equal(view.refinement_feedback, "增强暖光");
  assert.equal(view.result.generation.prompt_used, undefined);
  assert.equal(view.refinement_sources, undefined);
  assert.equal(view.previous_prompt, undefined);
});

test("Wan refinement request sends original reference before the previous result", async () => {
  const calls = [];
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    if (calls.length === 1) {
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            output: {
              choices: [
                { message: { content: [{ image: "https://example.com/output.png" }] } },
              ],
            },
            usage: { size: "1K" },
          }),
      };
    }
    return {
      ok: true,
      status: 200,
      headers: { get: () => "image/png" },
      arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
    };
  };

  try {
    const result = await callWanImageGeneration({
      apiKey: "test-key",
      wanTarget: "wan2.7-image",
      wanSize: "1K",
      imageBuffer: Buffer.from("previous"),
      mime: "image/png",
      prompt: "只调整光影",
      baseURL: "https://example.com/v1",
      moodReferenceBuffer: Buffer.from("original"),
      moodMime: "image/jpeg",
    });

    const request = JSON.parse(calls[0].options.body);
    const content = request.input.messages[0].content;
    assert.match(content[0].image, /^data:image\/jpeg;base64,/);
    assert.match(content[1].image, /^data:image\/png;base64,/);
    assert.equal(content[2].text, "只调整光影");
    assert.equal(result.dual_image, true);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

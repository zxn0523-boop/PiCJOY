import OpenAI from "openai";

import { WAN_TARGETS } from "../config/wan.mjs";
import {
  bufferToDataUrl,
  mimeFromFile,
  readImageDimensions,
  formatAspectRatio,
} from "../lib/image.mjs";
import { messageText } from "../lib/vision.mjs";
import {
  extractWan27PromptSet,
  extractFacadeReferenceAnalysis,
} from "./prompts/parse.mjs";
import {
  buildFacadeSystemPrompt,
  buildFacadeVisionUserContent,
  prepareFacadeGenerationPrompt,
} from "./prompts/facade.mjs";
import { runWanGeneration } from "./wan.mjs";

async function callFacadeVision({
  client,
  model,
  baseURL,
  wanTarget,
  wanSize,
  suDataUrl,
  facadeDataUrl,
  strict = false,
}) {
  const resp = await client.chat.completions.create({
    model,
    messages: [
      {
        role: "system",
        content: buildFacadeSystemPrompt(wanTarget, wanSize, { strict }),
      },
      {
        role: "user",
        content: buildFacadeVisionUserContent({
          suDataUrl,
          facadeDataUrl,
          baseURL,
          wanTarget,
          wanSize,
        }),
      },
    ],
    temperature: strict ? 0.2 : 0.25,
    max_tokens: 3840,
  });
  return messageText(resp.choices?.[0]?.message);
}

export async function runFacadeTransfer({
  apiKey,
  dashscopeKey,
  model,
  baseURL,
  suFile,
  facadeFile,
  wanTarget,
  wanSize,
  onPhase,
}) {
  const mime = mimeFromFile(suFile);
  const facadeMime = mimeFromFile(facadeFile);
  const suDataUrl = bufferToDataUrl(suFile.buffer, mime);
  const facadeDataUrl = bufferToDataUrl(facadeFile.buffer, facadeMime);
  const wanCfg = WAN_TARGETS[wanTarget];

  const client = new OpenAI({ apiKey, baseURL });
  const visionParams = {
    client,
    model,
    baseURL,
    wanTarget,
    wanSize,
    suDataUrl,
    facadeDataUrl,
  };

  onPhase?.("analyzing");

  let fullText = await callFacadeVision(visionParams);
  let wanSet = extractWan27PromptSet(fullText);
  let { raw: promptRaw, final: genPrompt } =
    prepareFacadeGenerationPrompt(wanSet);

  if (!promptRaw) {
    console.log("Facade: 【立面迁移指令】缺失，重试视觉分析…");
    fullText = await callFacadeVision({ ...visionParams, strict: true });
    wanSet = extractWan27PromptSet(fullText);
    ({ raw: promptRaw, final: genPrompt } =
      prepareFacadeGenerationPrompt(wanSet));
  }

  const facadeReferenceAnalysis = extractFacadeReferenceAnalysis(fullText);

  console.log(
    `\n========== FACADE_TRANSFER (${wanTarget}, ${wanSize}) ==========\n`
  );
  console.log(wanSet.formatted);
  if (genPrompt) {
    console.log("\n--- Wan prompt (final) ---\n", genPrompt);
  }
  console.log("\n====================================================\n");

  let generation;
  if (!genPrompt) {
    generation = {
      ok: false,
      error:
        "未生成有效的【立面迁移指令】，请重试或更换更清晰的 SU 体块/立面参考图",
    };
  } else {
    onPhase?.("generating");
    generation = await runWanGeneration({
      dashscopeKey,
      wanTarget,
      wanSize,
      suBuffer: suFile.buffer,
      suMime: mime,
      prompt: genPrompt,
      baseURL,
      refBuffer: facadeFile.buffer,
      refMime: facadeMime,
      logLabel: `Calling Wan ${wanTarget} (facade transfer)…`,
    });
    generation.prompt_raw = promptRaw;
  }

  const inputDimensions = readImageDimensions(suFile.buffer, mime);

  return {
    mode: "facade-transfer",
    model,
    base_url: baseURL,
    wan_target: wanTarget,
    wan_target_label: wanCfg.label,
    wan_size: wanSize,
    facade_reference_analysis: facadeReferenceAnalysis,
    raw_response: fullText,
    wan_prompt_raw: promptRaw || null,
    wan_prompt_final: genPrompt || null,
    wan27_prompt_set: wanSet,
    input_dimensions: inputDimensions,
    input_aspect_ratio: inputDimensions
      ? formatAspectRatio(inputDimensions.width, inputDimensions.height)
      : null,
    generation,
  };
}

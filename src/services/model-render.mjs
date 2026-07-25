import OpenAI from "openai";

import {
  atmosphereLabel,
  augmentPromptWithAtmosphere,
  normalizeAtmosphere,
} from "../config/atmosphere.mjs";
import {
  augmentPromptWithSceneFigures,
  normalizeSceneFigures,
  sceneFiguresLabel,
} from "../config/scene-figures.mjs";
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
  extractReferenceMoodAnalysis,
} from "./prompts/parse.mjs";
import {
  buildSystemPrompt,
  buildVisionUserContent,
  pickWanGenerationPrompt,
} from "./prompts/model-render.mjs";
import { runWanGeneration } from "./wan.mjs";

export async function runModelRender({
  apiKey,
  dashscopeKey,
  model,
  baseURL,
  suFile,
  moodFile,
  wanTarget,
  wanSize,
  atmospherePreset = "auto",
  sceneFigures = false,
  onPhase,
}) {
  const hasMoodReference = Boolean(moodFile?.buffer?.length);
  const atmosphere = normalizeAtmosphere(atmospherePreset);
  const withSceneFigures = normalizeSceneFigures(sceneFigures);
  const mime = mimeFromFile(suFile);
  const suDataUrl = bufferToDataUrl(suFile.buffer, mime);
  const moodMime = hasMoodReference ? mimeFromFile(moodFile) : null;
  const moodDataUrl = hasMoodReference
    ? bufferToDataUrl(moodFile.buffer, moodMime)
    : null;

  const client = new OpenAI({ apiKey, baseURL });
  const wanCfg = WAN_TARGETS[wanTarget];

  onPhase?.("analyzing");

  const resp = await client.chat.completions.create({
    model,
    messages: [
      {
        role: "system",
        content: buildSystemPrompt(
          wanTarget,
          wanSize,
          hasMoodReference,
          atmosphere,
          withSceneFigures
        ),
      },
      {
        role: "user",
        content: buildVisionUserContent({
          suDataUrl,
          moodDataUrl,
          baseURL,
          wanTarget,
          wanSize,
          hasMoodReference,
          atmospherePreset: atmosphere,
          sceneFigures: withSceneFigures,
        }),
      },
    ],
    temperature: 0.35,
    max_tokens: hasMoodReference ? 3584 : 3072,
  });

  const fullText = messageText(resp.choices?.[0]?.message);
  const referenceMoodAnalysis = hasMoodReference
    ? extractReferenceMoodAnalysis(fullText)
    : null;
  const wanSet = extractWan27PromptSet(fullText);
  let genPrompt = pickWanGenerationPrompt(wanSet, hasMoodReference);
  genPrompt = augmentPromptWithAtmosphere(genPrompt, atmosphere, hasMoodReference);
  genPrompt = augmentPromptWithSceneFigures(genPrompt, withSceneFigures);

  console.log(
    `\n========== WAN27_PROMPT_SET (${wanTarget}, ${wanSize}) ==========\n`
  );
  console.log(wanSet.formatted);
  console.log("\n====================================================\n");

  onPhase?.("generating");

  const generation = await runWanGeneration({
    dashscopeKey,
    wanTarget,
    wanSize,
    suBuffer: suFile.buffer,
    suMime: mime,
    prompt: genPrompt,
    baseURL,
    refBuffer: hasMoodReference ? moodFile.buffer : null,
    refMime: hasMoodReference ? moodMime : null,
    logLabel: hasMoodReference
      ? `Calling Wan ${wanTarget} (model-render + mood)…`
      : `Calling Wan ${wanTarget} (model-render)…`,
  });

  const inputDimensions = readImageDimensions(suFile.buffer, mime);

  return {
    mode: "model-render",
    model,
    base_url: baseURL,
    wan_target: wanTarget,
    wan_target_label: wanCfg.label,
    wan_size: wanSize,
    has_mood_reference: hasMoodReference,
    atmosphere_preset: atmosphere,
    atmosphere_label: atmosphereLabel(atmosphere),
    scene_figures: withSceneFigures,
    scene_figures_label: sceneFiguresLabel(withSceneFigures),
    reference_mood_analysis: referenceMoodAnalysis,
    raw_response: fullText,
    wan27_prompt_set: wanSet,
    wan27_image_pro_prompt: wanSet.primary,
    input_dimensions: inputDimensions,
    input_aspect_ratio: inputDimensions
      ? formatAspectRatio(inputDimensions.width, inputDimensions.height)
      : null,
    generation,
  };
}

import { WAN_TARGETS } from "../config/wan.mjs";
import { mimeFromFile, readImageDimensions, formatAspectRatio } from "../lib/image.mjs";
import {
  buildRefinementPrompt,
  normalizeRefinementCategory,
  normalizeRefinementFeedback,
  REFINEMENT_CATEGORIES,
} from "./prompts/refinement.mjs";
import { runWanGeneration } from "./wan.mjs";

export async function runRefinement({
  dashscopeKey,
  baseURL,
  previousFile,
  originalFile,
  wanTarget,
  wanSize,
  feedback,
  category,
  previousPrompt,
  onPhase,
}) {
  const previousMime = mimeFromFile(previousFile);
  const originalMime = originalFile ? mimeFromFile(originalFile) : null;
  const normalizedFeedback = normalizeRefinementFeedback(feedback);
  const normalizedCategory = normalizeRefinementCategory(category);
  const prompt = buildRefinementPrompt({
    feedback: normalizedFeedback,
    category: normalizedCategory,
    previousPrompt,
    hasOriginalReference: Boolean(originalFile),
  });

  onPhase?.("generating");
  const generation = await runWanGeneration({
    dashscopeKey,
    wanTarget,
    wanSize,
    suBuffer: previousFile.buffer,
    suMime: previousMime,
    prompt,
    baseURL,
    refBuffer: originalFile?.buffer || null,
    refMime: originalMime,
    logLabel: `Calling Wan ${wanTarget} (refinement)…`,
  });

  const inputDimensions = readImageDimensions(previousFile.buffer, previousMime);
  return {
    mode: "refinement",
    wan_target: wanTarget,
    wan_target_label: WAN_TARGETS[wanTarget]?.label || wanTarget,
    wan_size: wanSize,
    refinement_category: normalizedCategory,
    refinement_category_label: REFINEMENT_CATEGORIES[normalizedCategory],
    refinement_feedback: normalizedFeedback,
    has_original_reference: Boolean(originalFile),
    input_dimensions: inputDimensions,
    input_aspect_ratio: inputDimensions
      ? formatAspectRatio(inputDimensions.width, inputDimensions.height)
      : null,
    generation,
  };
}

export const SCENE_FIGURES_HINT =
  "在前景与中景添加符合建筑尺度的写实配景人物（成人身高约1.6–1.8米，与门洞、台阶、栏杆比例协调），" +
  "人物自然行走、驻足或交谈，丰富场景生活气息；人物不遮挡建筑主体与关键立面，数量适中（通常2–6人），" +
  "透视与消失点与建筑一致，光影与当前场景氛围统一，写实摄影质感。";

export const SCENE_FIGURES_WAN_SUFFIX =
  "前景与中景添加尺度准确的写实配景人物，自然活动，不遮挡建筑主体，丰富场景。";

export function normalizeSceneFigures(raw) {
  if (raw === true || raw === 1 || raw === "1") return true;
  if (raw === false || raw === 0 || raw === "0" || raw == null || raw === "") {
    return false;
  }
  const v = String(raw).trim().toLowerCase();
  if (["true", "yes", "on", "人物", "配景", "人物场景", "scene_figures"].includes(v)) {
    return true;
  }
  if (["false", "no", "off"].includes(v)) return false;
  return false;
}

export function sceneFiguresLabel(enabled) {
  return enabled ? "配景人物" : null;
}

export function sceneFiguresDirective(enabled) {
  if (!enabled) return "";
  return (
    `\n【用户选项：生成人物场景】\n` +
    `成图须在场景中纳入配景人物：${SCENE_FIGURES_HINT}\n` +
    `【主提示词】【参考图编辑指令】【氛围参照指令】及万相生图指令均须体现此要求。`
  );
}

export function augmentPromptWithSceneFigures(prompt, enabled) {
  const core = (prompt || "").trim();
  if (!core || !enabled) return core;
  if (core.includes(SCENE_FIGURES_WAN_SUFFIX.slice(0, 8))) return core;
  return `${core} ${SCENE_FIGURES_WAN_SUFFIX}`;
}

export function sceneFiguresExclusionNote(enabled, modelId = "wan2.7-image") {
  if (enabled) {
    return "- 用户已开启「生成人物场景」：须在前景/中景写入尺度准确的配景人物；勿写「画面无人物」。";
  }
  return `- 排除性要求写在正向描述中（如「画面无人物、无水印」）；勿输出 negative_prompt（${modelId} 不支持）。`;
}

export const REFINEMENT_CATEGORIES = {
  structure: "建筑结构",
  material: "材质",
  lighting: "光影",
  landscape: "配景",
  composition: "构图",
  style: "风格",
  other: "其他",
};

export function normalizeRefinementCategory(raw) {
  const value = String(raw || "").trim().toLowerCase();
  return Object.hasOwn(REFINEMENT_CATEGORIES, value) ? value : "other";
}

export function normalizeRefinementFeedback(raw) {
  return String(raw || "")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildRefinementPrompt({
  feedback,
  category,
  previousPrompt,
  hasOriginalReference,
}) {
  const normalizedFeedback = normalizeRefinementFeedback(feedback);
  const normalizedCategory = normalizeRefinementCategory(category);
  const categoryLabel = REFINEMENT_CATEGORIES[normalizedCategory];
  const originalContext = hasOriginalReference
    ? "图1是原始 SketchUp 建筑截图，仅用于校验建筑体量、外轮廓、楼层关系、主要开窗和相机透视；图2是上一版效果图，是本次直接编辑的底图。"
    : "图1是上一版效果图，是本次直接编辑的底图。";
  const retainedPrompt = normalizeRefinementFeedback(previousPrompt).slice(0, 1800);

  return `${originalContext}

本次修改类型：${categoryLabel}
用户明确修改要求：${normalizedFeedback}

编辑规则：
1. 只修改用户明确提出的部分；未提及区域、对象、建筑造型、相机位置、画面比例和整体构图尽量与上一版保持一致。
2. 严格保持建筑主体的体量关系、外轮廓剪影、楼层高度、退台、悬挑、主要洞口位置和透视，不得擅自增加、删除或重构建筑体块。
3. 修改后的材质、光影、景观和人物必须与原画面自然融合，保持写实建筑摄影或高端建筑 CGI 质感。
4. 禁止输出 SketchUp 白模、线框、CAD 视口、文字说明、前后对比拼图或多宫格，只输出一张修改后的完整效果图。
${retainedPrompt ? `5. 上一版生成意图仅作连续性参考：${retainedPrompt}` : ""}

直接执行图像编辑，不要解释修改过程。`.trim();
}

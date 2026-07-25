import { WAN_TARGETS, sizePromptHint } from "../../config/wan.mjs";
import { buildImagePart } from "../../lib/vision.mjs";

export const FACADE_MASSING_LOCK_SUFFIX =
  "刚性约束：以图2 SU体块为准，完整保留其建筑体量关系、外轮廓剪影、檐口与楼层高度、体块咬合、退台关系、主要开窗洞口位置与相机透视完全不变；" +
  "不得改变、增减或简化形体，不得套用图1的平面轮廓或建筑造型；图1仅提供立面表皮风格、材质与细部词典。";

export const FACADE_PHOTOREAL_SUFFIX =
  "成片为写实建筑摄影或高端建筑CGI，具真实材质肌理、物理正确光影与玻璃反射；" +
  "禁止SketchUp白模、素模色块、模型边线、CAD视口或线框质感。";

export function pickFacadeWanPrompt(wanSet) {
  return (wanSet.facade_transfer_instruction || "").trim();
}

export function augmentFacadeWanPrompt(prompt) {
  const core = (prompt || "").trim();
  if (!core) return "";
  let result = core;
  if (!result.includes("刚性约束") && !result.includes("以图2")) {
    result = `${result} ${FACADE_MASSING_LOCK_SUFFIX}`;
  }
  if (!result.includes("禁止SketchUp") && !result.includes("写实建筑摄影")) {
    result = `${result} ${FACADE_PHOTOREAL_SUFFIX}`;
  }
  return result;
}

export function prepareFacadeGenerationPrompt(wanSet) {
  const raw = pickFacadeWanPrompt(wanSet);
  const final = augmentFacadeWanPrompt(raw);
  return { raw, final };
}

export function buildFacadeSystemPrompt(wanTarget, wanSize, { strict = false } = {}) {
  const isPro = wanTarget === "wan2.7-image-pro";
  const base =
    "你是资深建筑立面设计与可视化专家，熟悉阿里云万相 2.7 双图编辑 API。" +
    "优先级：①严格保持图2 SU体块几何与构图不变；②将图1立面参考的风格/材质套用到图2表皮；③生成写实成片且去除SU素模质感。" +
    "绝不可为追求风格或写实而改动图2的体量、轮廓或透视。";
  const extra = isPro
    ? "目标模型 wan2.7-image-pro：可描述更丰富的立面材质层次、节点与细部。"
    : "目标模型 wan2.7-image：立面描述宜精炼，突出风格关键词与材质主调。";
  const strictExtra = strict
    ? " 上次指令不合格。本次【立面迁移指令】必须同时强调：以图2体块为刚性约束、图1仅作表皮风格参考、写实成片且禁止SU视口感。"
    : "";
  return `${base}${extra}${strictExtra} 输出分辨率 size: ${wanSize}。${sizePromptHint(wanSize)}`;
}

export function buildFacadeUserInstruction(wanTarget, wanSize) {
  const cfg = WAN_TARGETS[wanTarget];
  const isPro = wanTarget === "wan2.7-image-pro";

  return `万相双图顺序（与下文图号一致）：图1=立面参考图，图2=SU体块素模截图。

图1：立面参考图（仅提供立面风格、材质、分格与细部特征，不得改变图2形体）。
图2：SU 体块素模截图（刚性几何约束：体量、轮廓、比例、体块咬合、开窗洞口大体位置与相机视角必须以图2为准）。

目标万相模型：${cfg.id}
目标输出分辨率：${wanSize}

请用中文完成以下输出（严格遵守标题与【】小节格式）：

1) 输出 ANALYSIS: ，用 2–4 句精确描述图2 SU 体块：建筑类型、体块组合关系、檐口高度层次、主要体块轮廓与相机视角；不要编造立面材质。

2) 输出 FACADE_REFERENCE_ANALYSIS: ，用 3–5 句专门分析图1 立面参考：
   - 立面风格流派（现代极简/古典/参数化/砖石肌理等）
   - 主要材质与色彩（玻璃、石材、金属板、陶板、木材等，可写色值）
   - 开窗与幕墙节奏、竖向/横向分格
   - 檐口、线脚、雨棚、栏杆等细部特征
   不要复述图2体块信息。

3) 输出 WAN27_PROMPT_SET: ，包含以下小节：

【立面迁移指令】（必填，万相最终生图唯一依据，不得省略）
- 万相双图：图1=立面参考，图2=SU体块（API 上传顺序亦为先图1后图2）。
- 必须以「以图2 SU体块为刚性几何约束，完整保留图2的体量关系、外轮廓剪影、檐口高度、体块咬合、主要开窗洞口位置与相机透视不变，仅将图1的立面风格、材质体系与表皮细部作为贴图套用至图2表面，生成写实建筑摄影或高端建筑CGI成片…」开头。
- 必须复述 ANALYSIS 中图2的关键体块特征（如几层体块、是否悬挑/退台），防止形体漂移。
- 必须引用 FACADE_REFERENCE_ANALYSIS 中的风格与材质，但明确不得采用图1的建筑平面或造型。
- 写实要求：真实玻璃反射、金属/石材/混凝土肌理；禁止 SU 白模、边线、CAD 视口感。
- 禁止：改变楼层数、改变体块轮廓、改变建筑比例、旋转视角、套用图1建筑造型。
- ${isPro ? "180–300" : "150–250"} 字，这是最终万相生图指令。

【主提示词】
- 仅作备用记录；同样必须是写实成片描述；${cfg.mainMaxChars} 字以内。

【参考图编辑指令】
- 仅作备用；80–150 字。

【变体-日光】/【变体-氛围】
- 各 ${cfg.variantMaxChars} 字以内；保持同一立面语言，仅调整光照。

【推荐参数】
- model: ${cfg.id}，size: ${wanSize}，thinking_mode: true，watermark: false

禁止 SketchUp、截图、线框、CAD；除规定标题外不要输出其他内容。`;
}

export function buildFacadeVisionUserContent({
  suDataUrl,
  facadeDataUrl,
  baseURL,
  wanTarget,
  wanSize,
}) {
  return [
    {
      type: "text",
      text:
        "以下图片顺序与万相 API 一致：图1=立面参考（风格/材质来源），" +
        "图2=SU体块素模（刚性几何约束，成片必须严格保持图2体量与透视）。",
    },
    buildImagePart(facadeDataUrl, baseURL),
    buildImagePart(suDataUrl, baseURL),
    {
      type: "text",
      text: buildFacadeUserInstruction(wanTarget, wanSize),
    },
  ];
}

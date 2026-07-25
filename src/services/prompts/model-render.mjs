import { atmosphereDirective } from "../../config/atmosphere.mjs";
import { sceneFiguresDirective, sceneFiguresExclusionNote } from "../../config/scene-figures.mjs";
import { WAN_TARGETS, sizePromptHint } from "../../config/wan.mjs";
import { buildImagePart } from "../../lib/vision.mjs";

export function pickWanGenerationPrompt(wanSet, hasMoodReference) {
  if (hasMoodReference) {
    return (
      wanSet.mood_match_instruction ||
      wanSet.edit_instruction ||
      wanSet.primary ||
      ""
    ).trim();
  }
  return (wanSet.edit_instruction || wanSet.primary || "").trim();
}

export function buildSystemPrompt(
  wanTarget,
  wanSize,
  hasMoodReference,
  atmospherePreset = "auto",
  sceneFigures = false
) {
  const isPro = wanTarget === "wan2.7-image-pro";
  const base =
    "你是资深建筑可视化导演，熟悉阿里云万相 2.7 系列文生图与参考图编辑 API。" +
    "你能从 SketchUp 等简易三维截图中提炼建筑信息，并输出可直接粘贴到万相 input.messages.content.text 的中文提示词套件。";
  const extra = isPro
    ? "当前目标模型为 wan2.7-image-pro：可写更丰富的材质与光影细节；若需品牌色可写十六进制色值；画面需出现文字时用中文引号标出。"
    : "当前目标模型为 wan2.7-image：提示词应精炼、层次清晰，突出主体与氛围，避免冗长堆砌。";
  const moodExtra = hasMoodReference
    ? " 用户额外提供了光影氛围参考图：你必须单独分析其光照方向、色温、时段、天气、对比度与天空特征，并在成图提示词中明确指令「保持 SU 截图体块构图，迁移参考图光影氛围」。"
    : "";
  const atmosphereExtra = atmosphereDirective(atmospherePreset, hasMoodReference);
  const figuresExtra = sceneFiguresDirective(sceneFigures);
  const optsExtra = [atmosphereExtra, figuresExtra].filter(Boolean).join(" ");
  return `${base}${extra}${moodExtra}${optsExtra ? ` ${optsExtra}` : ""} 用户选定输出分辨率 size: ${wanSize}。${sizePromptHint(wanSize)}`;
}

export function buildUserInstruction(
  wanTarget,
  wanSize,
  hasMoodReference,
  atmospherePreset = "auto",
  sceneFigures = false
) {
  const cfg = WAN_TARGETS[wanTarget];
  const isPro = wanTarget === "wan2.7-image-pro";
  const sizeNote =
    wanSize === "1K"
      ? "1K 适合快速预览，主提示词宜略短。"
      : "2K 为常用标准分辨率（参考图编辑最高支持 2K）。";

  const imageIntro = hasMoodReference
    ? `图1：SketchUp（或类似）建筑模型视口截图（体块与构图来源）。
图2：光影氛围参考图（照明、色温、天空与整体氛围来源，不含建筑形体约束）。`
    : "附件是一张建筑三维模型（如 SketchUp）视口截图。";

  const moodAnalysisBlock = hasMoodReference
    ? `
1b) 再输出一行标题 REFERENCE_MOOD_ANALYSIS: ，用 2–4 句中文专门分析图2参考图：主光源方向与性质、色温（冷/暖）、时段（晨/午/暮/夜）、天气与天空、阴影软硬、整体对比度与情绪氛围。不要描述图2中的具体建筑形体。`
    : "";

  const atmosphereBlock = atmosphereDirective(atmospherePreset, hasMoodReference);
  const figuresBlock = sceneFiguresDirective(sceneFigures);
  const optionBlocks = [atmosphereBlock, figuresBlock].filter(Boolean).join("\n");

  const moodPromptSection = hasMoodReference
    ? `
【氛围参照指令】
- 用于万相双图编辑：图1=光影氛围参考，图2=SU 建筑截图（万相 API 中图片顺序亦为先图1后图2）。
- 以「保持图2的建筑体块、视角与构图不变，将图1的光影氛围、色温、天空色调、环境光与阴影特征迁移到写实建筑成片中…」开头。
- 必须融入 REFERENCE_MOOD_ANALYSIS 中的具体光影要素；120–220 字。
- 这是最终万相生图的首选指令。`
    : "";

  const editSection = hasMoodReference
    ? `【参考图编辑指令】
- 仅 SU 单图编辑时的备选指令；若已写【氛围参照指令】，本节可写与之等价的精简版。`
    : `【参考图编辑指令】
- 用户将 SU 截图作为参考图上传、调用 ${cfg.id} 图像编辑时使用。
- 以「将参考图中的…」或「保持参考图…」开头；保留体块与构图，补全写实材质、光影、景观与天空；80–180 字。${optionBlocks ? " 须严格符合上述用户选项要求。" : ""}`;

  const modelTips = isPro
    ? `- 面向 wan2.7-image-pro：可强调超高清细节、玻璃反射、金属质感、植被层次与天空体积光。
- 主提示词可略长、信息密度高；必要时在描述中给出关键材质色值（如 #8B7355 木饰面）。
- 【推荐参数】必须写明：model: wan2.7-image-pro，size: ${wanSize}，thinking_mode: true，watermark: false。`
    : `- 面向 wan2.7-image：语言简练，优先写清建筑形体、场景关系与光照，少写次要装饰。
- 避免超长句；每条变体聚焦 1–2 个视觉重点。
- 【推荐参数】必须写明：model: wan2.7-image，size: ${wanSize}，thinking_mode: true，watermark: false。`;

  const moodVariantsNote = hasMoodReference
    ? "- 【变体-日光】【变体-氛围】均应在同一光影基调（参考图2）下做轻微变化，而非完全另起炉灶。"
    : figuresBlock
      ? "- 【变体-日光】【变体-氛围】均须保留配景人物，仅调整光照或天气。"
      : atmosphereBlock
        ? "- 【变体-日光】【变体-氛围】均应在【用户选定氛围】基调下做轻微变化。"
        : "";

  return `${imageIntro}
目标万相模型：${cfg.id}（${cfg.label}）
目标输出分辨率：${wanSize}（${sizePromptHint(wanSize)}）
${sizeNote}
${optionBlocks}

请用中文完成以下输出（严格遵守标题与【】小节格式）：

1) 先输出一行标题 ANALYSIS: ，随后用 2–4 句中文概括${hasMoodReference ? "图1 SU 截图" : "截图"}：建筑类型与功能、主要材质与立面特征、场地与环境氛围。${moodAnalysisBlock}

2) 再输出一行标题 WAN27_PROMPT_SET: ，随后输出一套专用于 ${cfg.id} 的提示词，必须包含以下小节（每节标题单独一行，正文紧随其后）：

【主提示词】
- 用于万相文生图（text-to-image）的完整正向提示词，API 中 model 填 "${cfg.id}"。
- 公式：主体（建筑描述）+ 场景 + 风格 + 镜头语言 + 氛围词 + 细节修饰。${hasMoodReference ? "须与 REFERENCE_MOOD_ANALYSIS 的光影氛围一致。" : optionBlocks ? "须严格符合上述用户选项要求。" : ""}
- 写实建筑摄影或高端建筑 CGI 成片；禁止 SketchUp、截图、线框、坐标轴、CAD。
- 单段流畅中文，逗号/顿号分隔，不要编号列表；${cfg.mainMaxChars} 字以内。
${moodPromptSection}
${editSection}

【变体-日光】
- 晴朗日间、清晰阴影；${cfg.variantMaxChars} 字以内。

【变体-氛围】
- 另一氛围（黄昏暖光、雨后或夜景灯光）；${cfg.variantMaxChars} 字以内。

【推荐参数】
- 一行或数行，给出调用 ${cfg.id} 时建议的 parameters，其中 size 必须为 "${wanSize}"，便于用户复制到 API。

${modelTips}
${moodVariantsNote}

万相通用要点（内化执行，勿单独解释）：
- 写清景别（全景/中景/鸟瞰）与视角（人视/半鸟瞰）。
${sceneFiguresExclusionNote(sceneFigures, cfg.id)}
- 勿输出 prompt_extend；质量靠 thinking_mode。

除上述规定标题与小节外，不要输出任何其他内容。`;
}

export function buildVisionUserContent({
  suDataUrl,
  moodDataUrl,
  baseURL,
  wanTarget,
  wanSize,
  hasMoodReference,
  atmospherePreset = "auto",
  sceneFigures = false,
}) {
  const parts = [];
  if (hasMoodReference) {
    parts.push({
      type: "text",
      text: "图1 为 SketchUp 建筑模型截图，图2 为光影氛围参考图。请分别理解二者作用。",
    });
    parts.push(buildImagePart(suDataUrl, baseURL));
    parts.push(buildImagePart(moodDataUrl, baseURL));
  } else {
    parts.push(buildImagePart(suDataUrl, baseURL));
  }
  parts.push({
    type: "text",
    text: buildUserInstruction(
      wanTarget,
      wanSize,
      hasMoodReference,
      atmospherePreset,
      sceneFigures
    ),
  });
  return parts;
}

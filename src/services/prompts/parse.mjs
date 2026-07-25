export function extractAfterHeader(text, header) {
  const raw = (text || "").trim();
  const re = new RegExp(`${header}:\\s*([\\s\\S]*)`, "i");
  const m = raw.match(re);
  return m ? m[1].trim() : raw;
}

export function extractWan27PromptSet(text) {
  let body = extractAfterHeader(text, "WAN27_PROMPT_SET");
  if (body === (text || "").trim()) {
    body = extractAfterHeader(text, "WAN27_IMAGE_PRO_PROMPT_SET");
  }
  const sections = {};
  const re = /【([^】]+)】\s*([\s\S]*?)(?=\n【|$)/g;
  let m;
  while ((m = re.exec(body))) {
    sections[m[1].trim()] = m[2].trim();
  }

  const primary = sections["主提示词"] || sections["主方案"] || "";
  const mood_match_instruction =
    sections["氛围参照指令"] || sections["光影氛围匹配"] || "";
  const facade_transfer_instruction =
    sections["立面迁移指令"] || sections["立面套用指令"] || "";
  const edit_instruction =
    sections["参考图编辑指令"] || sections["参考图编辑"] || "";
  const api_params = sections["推荐参数"] || "";
  const variants = Object.entries(sections)
    .filter(([key]) => key.startsWith("变体"))
    .map(([, value]) => value);

  const formatted = Object.entries(sections)
    .map(([key, value]) => `【${key}】\n${value}`)
    .join("\n\n");

  return {
    sections,
    primary,
    mood_match_instruction,
    facade_transfer_instruction,
    edit_instruction,
    api_params,
    variants,
    formatted: formatted || body,
  };
}

export function extractReferenceMoodAnalysis(text) {
  const body = extractAfterHeader(text, "REFERENCE_MOOD_ANALYSIS");
  const cut = body.split(/\n\s*(?:WAN27_PROMPT_SET:|ANALYSIS:)\s*/i);
  return cut[0].trim();
}

export function extractFacadeReferenceAnalysis(text) {
  const body = extractAfterHeader(text, "FACADE_REFERENCE_ANALYSIS");
  const cut = body.split(/\n\s*(?:WAN27_PROMPT_SET:|ANALYSIS:)\s*/i);
  return cut[0].trim();
}

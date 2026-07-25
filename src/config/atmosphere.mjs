export const ATMOSPHERE_PRESETS = {
  auto: {
    id: "auto",
    label: "自动",
    hint: null,
    wanSuffix: null,
  },
  sunny: {
    id: "sunny",
    label: "晴天",
    hint:
      "晴朗日间：湛蓝天空、少量薄云、阳光直射、清晰硬朗的阴影、高对比度、明亮通透的写实建筑摄影；地面与玻璃有明确高光反射。",
    wanSuffix:
      "晴朗日间，蓝天少云，阳光直射，清晰硬阴影，明亮通透，写实建筑摄影成片。",
  },
  night: {
    id: "night",
    label: "夜景",
    hint:
      "夜景：深蓝天或漆黑天空，建筑内外灯光点亮，窗内暖色透光，街道或景观照明，人工光与暗部对比，适度光晕但不过曝。",
    wanSuffix:
      "夜景，建筑内外灯光点亮，窗内暖光，深空背景，写实夜间建筑摄影。",
  },
  rain: {
    id: "rain",
    label: "雨天",
    hint:
      "雨天或雨后：湿润路面与材质反光、天空灰蓝、雨丝或地面积水、柔和扩散光、略低饱和度、清冷湿润氛围。",
    wanSuffix:
      "雨天或雨后，湿润地面反光，灰蓝天空，柔和扩散光，清冷湿润氛围。",
  },
  fog: {
    id: "fog",
    label: "雾天",
    hint:
      "雾天：雾霭朦胧、空气透视明显、远处体块淡化、低对比柔光、神秘宁静氛围，细节随距离衰减。",
    wanSuffix: "雾天，雾霭朦胧，低对比柔光，空气透视，远处淡化。",
  },
  sunset: {
    id: "sunset",
    label: "黄昏",
    hint:
      "黄昏 golden hour：暖色夕照、低角度阳光、拉长阴影、天空橙金渐变、建筑立面暖调、柔和浪漫氛围。",
    wanSuffix: "黄昏暖光，金色夕照，低角度阳光，拉长阴影，天空橙金渐变。",
  },
  overcast: {
    id: "overcast",
    label: "阴天",
    hint:
      "阴天：均匀多云天光、无硬阴影、柔和平坦光照、中低对比、真实灰白天空，材质细节均匀可见。",
    wanSuffix: "阴天多云，均匀天光，柔光无硬阴影，中低对比度。",
  },
};

export const ATMOSPHERE_LIST = Object.values(ATMOSPHERE_PRESETS);

export function normalizeAtmosphere(raw) {
  const v = String(raw || "auto")
    .trim()
    .toLowerCase();
  if (v === "day" || v === "日光" || v === "晴天") return "sunny";
  if (v === "night" || v === "夜景") return "night";
  if (v === "rain" || v === "雨天" || v === "雨") return "rain";
  if (v === "fog" || v === "雾" || v === "雾天") return "fog";
  if (v === "sunset" || v === "黄昏" || v === "傍晚") return "sunset";
  if (v === "overcast" || v === "阴天") return "overcast";
  return ATMOSPHERE_PRESETS[v] ? v : "auto";
}

export function atmosphereLabel(id) {
  return ATMOSPHERE_PRESETS[normalizeAtmosphere(id)]?.label || "自动";
}

export function atmosphereDirective(presetId, hasMoodReference) {
  if (hasMoodReference || normalizeAtmosphere(presetId) === "auto") {
    return "";
  }
  const p = ATMOSPHERE_PRESETS[normalizeAtmosphere(presetId)];
  return (
    `\n【用户选定氛围】${p.label}\n` +
    `成图必须严格体现：${p.hint}\n` +
    `【主提示词】【参考图编辑指令】及最终万相生图指令均须贯彻此氛围，不得偏离。`
  );
}

export function augmentPromptWithAtmosphere(prompt, presetId, hasMoodReference) {
  const core = (prompt || "").trim();
  if (!core || hasMoodReference) return core;
  const id = normalizeAtmosphere(presetId);
  if (id === "auto") return core;
  const suffix = ATMOSPHERE_PRESETS[id]?.wanSuffix;
  if (!suffix) return core;
  if (core.includes(suffix.slice(0, 8))) return core;
  return `${core} ${suffix}`;
}

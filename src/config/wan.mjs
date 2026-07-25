export const WAN_TARGETS = {
  "wan2.7-image-pro": {
    id: "wan2.7-image-pro",
    label: "Wan2.7-Image-Pro（专业版 · 0.6元/张）",
    sizeHint: "2K",
    mainMaxChars: 450,
    variantMaxChars: 280,
  },
  "wan2.7-image": {
    id: "wan2.7-image",
    label: "Wan2.7-Image（标准版 · 0.3元/张）",
    sizeHint: "2K",
    mainMaxChars: 320,
    variantMaxChars: 220,
  },
};

export const WAN_SIZE_OPTIONS = {
  "wan2.7-image-pro": ["1K", "2K"],
  "wan2.7-image": ["1K", "2K"],
};

export const MODES = [
  {
    id: "model-render",
    label: "模型渲染",
    path: "/model-render",
    api_sync: "/api/analyze",
    api_async: "/api/tasks",
  },
  {
    id: "facade-transfer",
    label: "立面迁移",
    path: "/facade-transfer",
    api_sync: "/api/facade-transfer",
    api_async: "/api/tasks",
  },
];

export function allowedWanSizes(wanTarget) {
  return WAN_SIZE_OPTIONS[wanTarget] || ["1K", "2K"];
}

export function normalizeWanSize(wanTarget, raw) {
  const v = String(raw || "2K")
    .trim()
    .toUpperCase();
  const allowed = allowedWanSizes(wanTarget);
  return allowed.includes(v) ? v : "2K";
}

export function normalizeWanTarget(raw) {
  const v = String(raw || "wan2.7-image").trim().toLowerCase();
  if (v === "wan2.7-image-pro" || v === "pro" || v === "wan27-image-pro") {
    return "wan2.7-image-pro";
  }
  if (v === "wan2.7-image" || v === "image" || v === "wan27-image") {
    return "wan2.7-image";
  }
  return "wan2.7-image";
}

export function normalizeMode(raw) {
  const v = String(raw || "model-render").trim().toLowerCase();
  if (v === "facade-transfer" || v === "facade" || v === "立面迁移") {
    return "facade-transfer";
  }
  return "model-render";
}

export function sizePromptHint(size) {
  if (size === "1K") {
    return "1K 预览级：提示词聚焦主体、构图与整体氛围，避免过多微小细节描述。";
  }
  return "2K 标准：平衡细节密度与描述长度，适合常规建筑效果图。";
}

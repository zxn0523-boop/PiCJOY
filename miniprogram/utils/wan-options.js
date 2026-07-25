const WAN_MODELS = [
  { id: "wan2.7-image", label: "Wan 2.7（标准版 · 0.3元/张）" },
  { id: "wan2.7-image-pro", label: "Wan 2.7 Pro（专业版 · 0.6元/张）" },
];

const MODE_LABELS = {
  "model-render": "模型渲染",
  "facade-transfer": "立面迁移",
};

function wanLabel(id) {
  return WAN_MODELS.find((m) => m.id === id)?.label || id || "";
}

module.exports = {
  WAN_MODELS,
  MODE_LABELS,
  wanLabel,
  defaultModelIndex: 0,
};

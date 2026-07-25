const ATMOSPHERE_PRESETS = [
  { id: "auto", label: "自动" },
  { id: "sunny", label: "晴天" },
  { id: "night", label: "夜景" },
  { id: "rain", label: "雨天" },
  { id: "fog", label: "雾天" },
  { id: "sunset", label: "黄昏" },
  { id: "overcast", label: "阴天" },
];

module.exports = {
  ATMOSPHERE_PRESETS,
  defaultAtmosphere: "auto",
};

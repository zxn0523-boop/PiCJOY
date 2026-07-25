export function buildImagePart(dataUrl, baseURL) {
  const image_url = { url: dataUrl };
  if (baseURL.includes("siliconflow")) {
    image_url.detail = "high";
  }
  return { type: "image_url", image_url };
}

export function messageText(message) {
  const c = message?.content;
  if (typeof c === "string") return c.trim();
  if (Array.isArray(c)) {
    return c
      .filter((p) => p?.type === "text" && p.text)
      .map((p) => p.text)
      .join("\n")
      .trim();
  }
  return "";
}

export function readImageDimensions(buffer, mime) {
  if (!buffer?.length) return null;

  if (mime === "image/png" && buffer.length >= 24) {
    const sig = buffer.subarray(0, 8).toString("hex");
    if (sig === "89504e470d0a1a0a") {
      const width = buffer.readUInt32BE(16);
      const height = buffer.readUInt32BE(20);
      if (width > 0 && height > 0) return { width, height };
    }
  }

  if (mime === "image/jpeg" || mime === "image/jpg") {
    let offset = 2;
    while (offset < buffer.length) {
      if (buffer[offset] !== 0xff) break;
      const marker = buffer[offset + 1];
      if (marker === 0xd8) {
        offset += 2;
        continue;
      }
      if (marker === 0xd9 || marker === 0xda) break;
      const len = buffer.readUInt16BE(offset + 2);
      if (
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf)
      ) {
        const height = buffer.readUInt16BE(offset + 5);
        const width = buffer.readUInt16BE(offset + 7);
        if (width > 0 && height > 0) return { width, height };
      }
      offset += 2 + len;
    }
  }

  return null;
}

function gcd(a, b) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export function formatAspectRatio(width, height) {
  if (!width || !height) return null;
  const g = gcd(width, height);
  return `${Math.round(width / g)}:${Math.round(height / g)}`;
}

export function bufferToDataUrl(buffer, mime) {
  return `data:${mime};base64,${buffer.toString("base64")}`;
}

const PNG_SIGNATURE = Buffer.from("89504e470d0a1a0a", "hex");
const WAN_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/bmp",
  "image/webp",
]);

function hasPngSignature(buffer) {
  return Boolean(
    buffer?.length >= PNG_SIGNATURE.length &&
      buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)
  );
}

function parsePngChunks(buffer) {
  if (!hasPngSignature(buffer)) return null;

  const chunks = [];
  let offset = PNG_SIGNATURE.length;
  while (offset + 12 <= buffer.length) {
    const dataLength = buffer.readUInt32BE(offset);
    const end = offset + 12 + dataLength;
    if (end > buffer.length) {
      throw new Error("PNG 文件数据不完整，请重新导出后上传");
    }
    const type = buffer.subarray(offset + 4, offset + 8).toString("ascii");
    chunks.push({ type, raw: buffer.subarray(offset, end) });
    offset = end;
    if (type === "IEND") break;
  }

  if (
    chunks[0]?.type !== "IHDR" ||
    !chunks.some((chunk) => chunk.type === "IDAT") ||
    chunks.at(-1)?.type !== "IEND"
  ) {
    throw new Error("PNG 文件结构无效，请重新导出后上传");
  }
  return chunks;
}

export function isAnimatedPng(buffer) {
  const chunks = parsePngChunks(buffer);
  return Boolean(chunks?.some((chunk) => chunk.type === "acTL"));
}

export function apngToStaticPng(buffer) {
  const chunks = parsePngChunks(buffer);
  if (!chunks?.some((chunk) => chunk.type === "acTL")) return buffer;

  // A valid APNG always carries a regular PNG default image in IDAT chunks.
  // Removing only the animation-control/frame chunks leaves that static image
  // intact, including the original CRCs of all retained chunks.
  const animationChunks = new Set(["acTL", "fcTL", "fdAT"]);
  return Buffer.concat([
    PNG_SIGNATURE,
    ...chunks
      .filter((chunk) => !animationChunks.has(chunk.type))
      .map((chunk) => chunk.raw),
  ]);
}

export function normalizeModelImage(buffer, declaredMime = "") {
  const detectedMime = mimeFromBuffer(buffer, "");
  if (!detectedMime) {
    throw new Error("无法识别图片格式，请上传普通 JPG、PNG、BMP 或 WebP 图片");
  }

  if (detectedMime === "image/png" && isAnimatedPng(buffer)) {
    return {
      buffer: apngToStaticPng(buffer),
      mimetype: "image/png",
      normalized_from: "image/apng",
    };
  }

  if (!WAN_IMAGE_MIMES.has(detectedMime)) {
    const format = detectedMime === "image/gif" ? "GIF 动图" : declaredMime || detectedMime;
    throw new Error(
      `${format}暂不支持，请转换为普通 JPG、PNG、BMP 或 WebP 图片后重试`
    );
  }

  return { buffer, mimetype: detectedMime, normalized_from: null };
}

export function mimeFromFile(file) {
  const mt = file?.mimetype || "";
  if (["image/png", "image/jpeg", "image/webp", "image/bmp", "image/gif"].includes(mt)) {
    return mt;
  }
  const name = (file?.originalname || "").toLowerCase();
  if (name.endsWith(".png")) return "image/png";
  if (name.endsWith(".jpg") || name.endsWith(".jpeg")) return "image/jpeg";
  if (name.endsWith(".webp")) return "image/webp";
  if (name.endsWith(".bmp")) return "image/bmp";
  if (name.endsWith(".gif")) return "image/gif";
  return "image/png";
}

export function mimeFromBuffer(buffer, fallback = "image/png") {
  if (!buffer?.length) return fallback;
  if (hasPngSignature(buffer)) return "image/png";
  if (buffer[0] === 0xff && buffer[1] === 0xd8) return "image/jpeg";
  if (
    buffer.length >= 6 &&
    (buffer.subarray(0, 6).toString("ascii") === "GIF87a" ||
      buffer.subarray(0, 6).toString("ascii") === "GIF89a")
  ) {
    return "image/gif";
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  if (buffer.length >= 2 && buffer.subarray(0, 2).toString("ascii") === "BM") {
    return "image/bmp";
  }
  return fallback;
}

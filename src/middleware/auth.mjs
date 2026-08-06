import crypto from "node:crypto";

import { isCloudEnv } from "../lib/cloudbase.mjs";

const DEFAULT_WECHAT_SOURCES = new Set(["wx_client", "wx_devtools"]);
const OPEN_ID_RE = /^[A-Za-z0-9_-]{6,160}$/;

function header(req, name) {
  const value = req.headers?.[name.toLowerCase()];
  const first = Array.isArray(value) ? value[0] : value;
  return typeof first === "string" ? first.trim() : "";
}

function csvEnv(name) {
  return String(process.env[name] || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

function authError(res, status, code, detail) {
  return res.status(status).json({ detail, code });
}

function isLocalDevelopment() {
  return !isCloudEnv() && process.env.NODE_ENV !== "production";
}

function safeEqual(left, right) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function bearerToken(req) {
  const authorization = header(req, "authorization");
  return authorization.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length).trim()
    : "";
}

function generationTokenConfig() {
  const token = String(process.env.GENERATION_API_TOKEN || "").trim();
  if (!token) return { configured: false, valid: false, token: "" };
  const placeholder = /replace|change-me|example/i.test(token);
  return {
    configured: true,
    valid: token.length >= 32 && !placeholder,
    token,
  };
}

export function resolveWechatIdentity(req) {
  const allowedAppIds = csvEnv("WECHAT_APPIDS");
  if (!allowedAppIds.length) {
    return {
      ok: false,
      status: 503,
      code: "AUTH_CONFIG_MISSING",
      detail: "服务端未配置 WECHAT_APPIDS，已拒绝生成请求",
    };
  }

  const pairs = [
    {
      openid: header(req, "x-wx-openid"),
      appid: header(req, "x-wx-appid"),
    },
    {
      openid: header(req, "x-wx-from-openid"),
      appid: header(req, "x-wx-from-appid"),
    },
  ];
  const identity = pairs.find(
    ({ openid, appid }) =>
      OPEN_ID_RE.test(openid) && allowedAppIds.includes(appid)
  );
  if (!identity) {
    return {
      ok: false,
      status: 401,
      code: "WECHAT_IDENTITY_REQUIRED",
      detail: "仅允许已授权微信小程序用户调用",
    };
  }

  // TCB_ENV selects the environment used by the server-side CloudBase SDK.
  // It is not necessarily the environment carried by callContainer (for
  // example when storage, hosting, or shared environments are separated).
  // Only enforce the caller environment when an explicit allowlist is set.
  const allowedEnvIds = csvEnv("WECHAT_ENV_IDS");
  const requestEnv = header(req, "x-wx-env");
  if (allowedEnvIds.length && !allowedEnvIds.includes(requestEnv)) {
    return {
      ok: false,
      status: 401,
      code: "WECHAT_ENV_MISMATCH",
      detail: "微信云环境身份校验失败",
    };
  }

  const configuredSources = csvEnv("WECHAT_ALLOWED_SOURCES");
  const allowedSources = configuredSources.length
    ? new Set(configuredSources.map((value) => value.toLowerCase()))
    : DEFAULT_WECHAT_SOURCES;
  const source = header(req, "x-wx-source").toLowerCase();
  // Some CloudBase callContainer paths inject OpenID and AppID but omit
  // X-WX-SOURCE. Treat it as auxiliary routing metadata: validate it when
  // present, but do not reject an otherwise verified Mini Program identity.
  if (source && !allowedSources.has(source)) {
    return {
      ok: false,
      status: 401,
      code: "WECHAT_SOURCE_UNSUPPORTED",
      detail: "微信调用来源不受支持",
    };
  }

  return {
    ok: true,
    auth: {
      kind: "wechat",
      subject: identity.openid,
      appid: identity.appid,
      source: source || "cloudbase",
    },
  };
}

export function requireWechatCloudUser(req, res, next) {
  if (isLocalDevelopment()) {
    req.auth = { kind: "local", subject: "local-dev" };
    return next();
  }

  const result = resolveWechatIdentity(req);
  if (!result.ok) {
    return authError(res, result.status, result.code, result.detail);
  }
  req.auth = result.auth;
  return next();
}

export function requirePrivateGenerationApi(req, res, next) {
  if (isLocalDevelopment()) {
    req.auth = { kind: "local", subject: "local-dev" };
    return next();
  }

  const config = generationTokenConfig();
  if (config.configured && !config.valid) {
    return authError(
      res,
      503,
      "AUTH_CONFIG_INVALID",
      "GENERATION_API_TOKEN 必须是至少 32 位的随机值"
    );
  }

  const supplied = bearerToken(req);
  if (!config.valid || !supplied || !safeEqual(supplied, config.token)) {
    return authError(
      res,
      401,
      "GENERATION_AUTH_REQUIRED",
      "该生成接口不允许匿名公网调用"
    );
  }

  req.auth = { kind: "bearer", subject: "private-api" };
  return next();
}

export function formatApiError(err) {
  const status = err?.status;
  let body = err?.error;
  if (typeof body === "object" && body !== null) {
    body = body.message || JSON.stringify(body);
  }
  if (!body && err?.response) {
    try {
      body =
        typeof err.response === "string"
          ? err.response
          : JSON.stringify(err.response);
    } catch {
      /* ignore */
    }
  }
  const text = String(body || err?.message || "");
  let hint = "";
  if (status === 401 && text.toLowerCase().includes("invalid")) {
    hint =
      " Key 与接口不匹配：百炼 Key 请用 SILICON_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1。";
  } else if (
    status === 403 &&
    text.toLowerCase().includes("identity verification")
  ) {
    hint = " 请在硅基流动完成实名认证（仅硅基流动 Key）。";
  } else if (status === 403) {
    hint = " 常见原因：未实名、余额不足或无该模型权限。";
  }
  const parts = [
    status ? `HTTP ${status}` : null,
    body || err?.message || String(err),
    hint || null,
  ].filter(Boolean);
  return parts.join(" — ");
}

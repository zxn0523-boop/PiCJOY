function initWanPage(opts) {
  const go = document.getElementById("go");
  const err = document.getElementById("err");
  const statusEl = document.getElementById("status");
  const outBlock = document.getElementById("out-block");
  const imageBlock = document.getElementById("image-block");
  const resultImg = document.getElementById("result-img");
  const resultMeta = document.getElementById("result-meta");
  const genWarn = document.getElementById("gen-warn");
  const downloadBtn = document.getElementById("download-img");
  const promptEl = document.getElementById("prompt");
  const rawEl = document.getElementById("raw");
  const copyBtn = document.getElementById("copy");
  const wanTargetSelect = document.getElementById("wan-target");
  const wanSizeSelect = document.getElementById("wan-size");
  const outTitle = document.getElementById("out-title");
  const fileInput = document.getElementById("file");

  let lastData = null;
  let lastResultDataUrl = null;
  let wanSizesByTarget = {
    "wan2.7-image-pro": ["1K", "2K"],
    "wan2.7-image": ["1K", "2K"],
  };

  function syncSizeOptions() {
    const target = wanTargetSelect.value;
    const allowed = wanSizesByTarget[target] || ["1K", "2K"];
    const prev = wanSizeSelect.value;
    wanSizeSelect.innerHTML = "";
    for (const size of allowed) {
      const opt = document.createElement("option");
      opt.value = size;
      opt.textContent = size;
      wanSizeSelect.appendChild(opt);
    }
    wanSizeSelect.value = allowed.includes(prev) ? prev : "2K";
  }

  wanTargetSelect?.addEventListener("change", syncSizeOptions);

  fileInput.addEventListener("change", () => {
    err.hidden = true;
    statusEl.hidden = true;
    outBlock.hidden = true;
    imageBlock.hidden = true;
    genWarn.hidden = true;
    opts.onFileChange?.();
  });

  go.addEventListener("click", async () => {
    if (!opts.canSubmit()) return;
    err.hidden = true;
    statusEl.hidden = false;
    statusEl.textContent =
      "正在分析、生成提示词并调用万相生图，请稍候（约 30–120 秒）…";
    go.disabled = true;
    outBlock.hidden = true;
    imageBlock.hidden = true;
    genWarn.hidden = true;
    lastResultDataUrl = null;

    const fd = new FormData();
    fd.append(opts.fileField, fileInput.files[0]);
    opts.extraFields?.(fd);
    fd.append("wan_target", wanTargetSelect.value);
    fd.append("wan_size", wanSizeSelect.value);

    try {
      const res = await fetch(opts.apiUrl, { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || res.statusText || "请求失败");

      lastData = data;
      promptEl.textContent = opts.formatPrompt(data);
      rawEl.textContent = data.raw_response || "";
      if (outTitle) {
        const size = data.wan_size || wanSizeSelect.value;
        outTitle.textContent = `万相 ${data.wan_target || wanTargetSelect.value} · ${size} 提示词`;
      }
      outBlock.hidden = false;

      const gen = data.generation;
      statusEl.textContent = gen?.ok ? "完成" : "提示词已生成，但生图未完成";
      if (gen?.ok && gen.data_url) {
        lastResultDataUrl = gen.data_url;
        resultImg.src = gen.data_url;
        resultMeta.textContent = opts.formatMeta(data, gen).join(" · ");
        if (gen.size_param_note) {
          genWarn.textContent = gen.size_param_note;
          genWarn.hidden = false;
        }
        imageBlock.hidden = false;
      } else {
        genWarn.textContent = `生图失败：${gen?.error || "未知错误"}（提示词仍可用）`;
        genWarn.hidden = false;
        imageBlock.hidden = false;
        resultImg.removeAttribute("src");
        resultMeta.textContent = gen?.prompt_used
          ? `已尝试：${gen.prompt_used.slice(0, 80)}…`
          : "";
      }
    } catch (e) {
      err.textContent = String(e.message || e);
      err.hidden = false;
      statusEl.hidden = true;
    } finally {
      go.disabled = !opts.canSubmit();
    }
  });

  fetch("/api/config")
    .then((r) => r.json())
    .then((c) => {
      const label = document.getElementById("model-label");
      if (label) label.textContent = c.model || "—";
      if (c.wan_sizes) wanSizesByTarget = c.wan_sizes;
      if (c.wan_targets?.length) {
        wanTargetSelect.innerHTML = "";
        for (const t of c.wan_targets) {
          const opt = document.createElement("option");
          opt.value = t.id;
          opt.textContent = t.label;
          wanTargetSelect.appendChild(opt);
        }
        if (c.default_wan_target) wanTargetSelect.value = c.default_wan_target;
      }
      syncSizeOptions();
      if (c.default_wan_size) {
        const allowed = wanSizesByTarget[wanTargetSelect.value] || ["1K", "2K"];
        if (allowed.includes(c.default_wan_size)) {
          wanSizeSelect.value = c.default_wan_size;
        }
      }
    })
    .catch(() => {
      const label = document.getElementById("model-label");
      if (label) label.textContent = "（未连接）";
    });

  async function copyText(text, btn, ok, def) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      btn.textContent = ok;
      setTimeout(() => (btn.textContent = def), 1500);
    } catch {
      btn.textContent = "复制失败";
      setTimeout(() => (btn.textContent = def), 1500);
    }
  }

  copyBtn.addEventListener("click", () =>
    copyText(promptEl.textContent || "", copyBtn, "已复制", "复制全套")
  );

  const copyPrimaryBtn = document.getElementById("copy-primary");
  if (copyPrimaryBtn) {
    copyPrimaryBtn.addEventListener("click", () =>
      copyText(
        opts.copyPrimary(lastData) || "",
        copyPrimaryBtn,
        "已复制",
        "仅复制主提示词"
      )
    );
  }

  if (opts.extraCopyBtn) {
    const btn = document.getElementById(opts.extraCopyBtn.id);
    btn?.addEventListener("click", () =>
      copyText(
        opts.extraCopyBtn.getText(lastData) || "",
        btn,
        "已复制",
        opts.extraCopyBtn.label
      )
    );
  }

  downloadBtn?.addEventListener("click", () => {
    if (!lastResultDataUrl) return;
    const a = document.createElement("a");
    a.href = lastResultDataUrl;
    a.download = `${opts.downloadPrefix || "wan"}-${Date.now()}.png`;
    a.click();
  });

  syncSizeOptions();
}

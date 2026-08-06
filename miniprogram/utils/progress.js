const PHASE_LABELS = {
  upload: "上传图片…",
  create: "创建任务…",
  pending: "排队中…",
  preparing: "读取上一版成图…",
  analyzing: "AI 分析截图…",
  generating: "万相生图中…",
};

const PHASE_FLOOR = {
  upload: 8,
  create: 14,
  pending: 18,
  preparing: 24,
  analyzing: 32,
  generating: 55,
};

/** 典型全流程约 3.5 分钟 */
const ESTIMATED_MS = 210000;

function formatEta(ms) {
  if (ms <= 0) return "即将完成…";
  if (ms >= 60000) {
    return `约还需 ${Math.ceil(ms / 60000)} 分钟`;
  }
  return `约还需 ${Math.ceil(ms / 1000)} 秒`;
}

function formatElapsed(ms) {
  const totalSec = Math.floor(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  if (min > 0) return `已等待 ${min} 分 ${sec} 秒`;
  return `已等待 ${sec} 秒`;
}

function createTaskProgress(page) {
  let start = 0;
  let phase = "upload";
  let timer = null;

  function tick() {
    const elapsed = start ? Date.now() - start : 0;
    const timePct = Math.min(94, (elapsed / ESTIMATED_MS) * 100);
    const floor = PHASE_FLOOR[phase] || 5;
    const progress = Math.round(Math.max(floor, timePct));
    const remain = ESTIMATED_MS - elapsed;

    page.setData({
      progress,
      statusText: PHASE_LABELS[phase] || phase,
      etaText: formatEta(remain),
      elapsedText: formatElapsed(elapsed),
    });
  }

  return {
    start() {
      start = Date.now();
      phase = "upload";
      tick();
      timer = setInterval(tick, 1000);
    },
    setPhase(next) {
      if (PHASE_LABELS[next]) {
        phase = next;
        tick();
      }
    },
    finish() {
      if (timer) clearInterval(timer);
      timer = null;
      page.setData({
        progress: 100,
        statusText: "完成",
        etaText: "",
        elapsedText: formatElapsed(Date.now() - start),
      });
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
      page.setData({
        progress: 0,
        statusText: "",
        etaText: "",
        elapsedText: "",
      });
    },
  };
}

module.exports = { createTaskProgress };

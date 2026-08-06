const STORAGE_KEY = "render_history_v1";
const MAX_ITEMS = 50;

const { MODE_LABELS, wanLabel } = require("./wan-options");
const { ATMOSPHERE_PRESETS } = require("./atmosphere-presets");

function atmosphereLabel(id) {
  const preset = ATMOSPHERE_PRESETS.find((p) => p.id === id);
  return preset?.label || null;
}

function readAll() {
  try {
    return wx.getStorageSync(STORAGE_KEY) || [];
  } catch {
    return [];
  }
}

function writeAll(list) {
  wx.setStorageSync(STORAGE_KEY, list);
}

function formatTime(ts) {
  const d = new Date(ts || Date.now());
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function buildRecord({
  id,
  mode,
  wan_target,
  wan_size,
  atmosphere_preset,
  atmosphere_label,
  scene_figures,
  status,
  error,
  image_url,
  cloud_file_id,
  created_at,
  task_type,
  parent_task_id,
  root_task_id,
  revision_no,
  refinement_feedback,
  refinement_category,
}) {
  const preset = atmosphere_preset || "auto";
  const label =
    atmosphere_label ||
    (preset !== "auto" ? atmosphereLabel(preset) : null);
  return {
    id,
    mode,
    modeLabel: MODE_LABELS[mode] || mode,
    wan_target,
    wanTargetLabel: wanLabel(wan_target),
    wan_size,
    atmosphere_preset: preset,
    atmosphere_label: label,
    scene_figures: Boolean(scene_figures),
    status: status || "done",
    error: error || null,
    image_url: image_url || null,
    cloud_file_id: cloud_file_id || null,
    task_type: task_type || "initial",
    parent_task_id: parent_task_id || null,
    root_task_id: root_task_id || id,
    revision_no: Number(revision_no) || 0,
    refinement_feedback: refinement_feedback || null,
    refinement_category: refinement_category || null,
    created_at: created_at || Date.now(),
    timeText: formatTime(created_at || Date.now()),
  };
}

function upsert(record) {
  let list = readAll();
  list = list.filter((x) => x.id !== record.id);
  list.unshift(record);
  if (list.length > MAX_ITEMS) {
    list = list.slice(0, MAX_ITEMS);
  }
  writeAll(list);
  return record;
}

function addFromTask(task, imageUrl) {
  const g = task?.result?.generation;
  const url = imageUrl || g?.image_url || g?.remote_url || null;
  return upsert(
    buildRecord({
      id: task.id,
      mode: task.mode,
      wan_target: task.wan_target,
      wan_size: task.wan_size,
      atmosphere_preset:
        task.atmosphere_preset ||
        task.result?.atmosphere_preset ||
        "auto",
      atmosphere_label:
        task.result?.atmosphere_label ||
        (task.atmosphere_preset && task.atmosphere_preset !== "auto"
          ? atmosphereLabel(task.atmosphere_preset)
          : null),
      scene_figures:
        Boolean(task.scene_figures) ||
        Boolean(task.result?.scene_figures),
      status: task.status,
      error: task.error,
      image_url: url,
      cloud_file_id: g?.cloud_file_id || null,
      task_type: task.task_type || "initial",
      parent_task_id: task.parent_task_id || null,
      root_task_id: task.root_task_id || task.id,
      revision_no: task.revision_no || 0,
      refinement_feedback: task.refinement_feedback || null,
      refinement_category: task.refinement_category || null,
      created_at: task.created_at || task.updated_at || Date.now(),
    })
  );
}

function addFailed({ id, mode, wan_target, wan_size, error }) {
  return upsert(
    buildRecord({
      id: id || `local_${Date.now()}`,
      mode,
      wan_target,
      wan_size,
      status: "failed",
      error,
      image_url: null,
      created_at: Date.now(),
    })
  );
}

function listHistory() {
  return readAll().map((item) => ({
    ...item,
    timeText: item.timeText || formatTime(item.created_at),
  }));
}

function getHistory(id) {
  return readAll().find((x) => x.id === id) || null;
}

function removeHistory(id) {
  writeAll(readAll().filter((x) => x.id !== id));
}

function clearHistory() {
  writeAll([]);
}

module.exports = {
  addFromTask,
  addFailed,
  listHistory,
  getHistory,
  removeHistory,
  clearHistory,
  formatTime,
};

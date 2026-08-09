import { useCloudDb, dbCreateTask, dbGetTask, dbUpdateTask } from "./cloud-db.mjs";

const memory = new Map();
const persistChains = new Map();
let idCounter = 0;

export async function createTask(input) {
  const id = `task_${Date.now()}_${++idCounter}`;
  const task = {
    id,
    status: "pending",
    phase: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    ...input,
  };

  memory.set(id, task);

  if (useCloudDb()) {
    const pending = dbCreateTask(task).catch((err) => {
      console.error("dbCreateTask failed (memory fallback ok):", err.message);
    }).finally(() => {
      if (persistChains.get(task.id) === pending) persistChains.delete(task.id);
    });
    persistChains.set(task.id, pending);
  }

  return task;
}

export async function getTask(id) {
  if (memory.has(id)) {
    return memory.get(id);
  }
  if (useCloudDb()) {
    const fromDb = await dbGetTask(id);
    if (fromDb) memory.set(id, fromDb);
    return fromDb;
  }
  return null;
}

export async function updateTask(id, patch) {
  const task = memory.get(id);
  const nextPatch = { ...patch, updatedAt: Date.now() };

  let persisted = null;
  if (useCloudDb()) {
    const previous = persistChains.get(id);
    const ready = previous ? previous.catch(() => null) : Promise.resolve();
    const next = ready
      .then(() => dbUpdateTask(id, nextPatch))
      .finally(() => {
        if (persistChains.get(id) === next) persistChains.delete(id);
      });
    persistChains.set(id, next);
    persisted = await next;
  }

  // Publish the new in-memory state only after the shared database accepts it.
  // This prevents one container from reporting "done" while another still sees
  // a nullable or incomplete result document.
  if (task) {
    Object.assign(task, nextPatch);
  }

  return task || persisted || null;
}

function slimResult(result) {
  if (!result) return null;
  const out = { mode: result.mode, generation: null };
  if (result.generation) {
    const g = { ...result.generation };
    delete g.data_url;
    delete g.prompt_used;
    if (!g.image_url && g.remote_url) {
      g.image_url = g.remote_url;
    }
    out.generation = g;
  }
  return out;
}

export function taskPublicView(task) {
  if (!task) return null;
  return {
    id: task.id,
    mode: task.mode,
    status: task.status,
    phase: task.phase,
    wan_target: task.wan_target,
    wan_size: task.wan_size,
    atmosphere_preset: task.atmosphere_preset || "auto",
    scene_figures: Boolean(task.scene_figures),
    task_type: task.task_type || "initial",
    parent_task_id: task.parent_task_id || null,
    root_task_id: task.root_task_id || task.id,
    revision_no: Number(task.revision_no) || 0,
    refinement_feedback: task.refinement_feedback || null,
    refinement_category: task.refinement_category || null,
    created_at: task.createdAt,
    updated_at: task.updatedAt,
    error: task.error || null,
    result: task.status === "done" ? slimResult(task.result) : null,
  };
}

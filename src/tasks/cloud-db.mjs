import { getCloudApp, isCloudEnv } from "../lib/cloudbase.mjs";

function collection() {
  return getCloudApp().database().collection("tasks");
}

let collectionReady;

async function ensureCollection() {
  if (!collectionReady) {
    const db = getCloudApp().database();
    collectionReady = Promise.resolve().then(() => db.createCollection("tasks")).catch((err) => {
      if (!/exist|already|已存在/i.test(err?.message || "")) {
        console.warn("[tasks] create collection warning:", err?.message || err);
      }
    });
  }
  await collectionReady;
}

export function useCloudDb() {
  return isCloudEnv();
}

export async function dbCreateTask(task) {
  await ensureCollection();
  const { keys, files, ...safe } = task;
  await collection().doc(task.id).set(safe);
  return task;
}

export async function dbGetTask(id) {
  await ensureCollection();
  const res = await collection().doc(id).get();
  return res?.data?.[0] || null;
}

export function prepareTaskUpdate(db, patch) {
  const { keys, files, ...safe } = patch;
  const update = { ...safe };
  for (const field of ["result", "metrics"]) {
    if (!Object.prototype.hasOwnProperty.call(update, field)) continue;
    // CloudBase otherwise expands nested object fields. That fails when an
    // existing value is null (for example: result.atmosphere_label).
    update[field] = db.command.set(update[field]);
  }
  return update;
}

export async function dbUpdateTask(id, patch) {
  await ensureCollection();
  const db = getCloudApp().database();
  const update = prepareTaskUpdate(db, patch);
  await collection().doc(id).update(update);
  const task = await dbGetTask(id);
  return task;
}

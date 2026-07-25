import { getCloudApp, isCloudEnv } from "../lib/cloudbase.mjs";

function collection() {
  return getCloudApp().database().collection("tasks");
}

export function useCloudDb() {
  return isCloudEnv();
}

export async function dbCreateTask(task) {
  const { keys, files, ...safe } = task;
  await collection().doc(task.id).set(safe);
  return task;
}

export async function dbGetTask(id) {
  const res = await collection().doc(id).get();
  return res?.data?.[0] || null;
}

export async function dbUpdateTask(id, patch) {
  const { keys, files, ...safe } = patch;
  await collection().doc(id).update(safe);
  const task = await dbGetTask(id);
  return task;
}

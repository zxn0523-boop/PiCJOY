import { getCloudApp, isCloudEnv } from "../lib/cloudbase.mjs";

const COLLECTION_NAME = "test_events";
let collectionReady;

async function ensureCollection() {
  if (!isCloudEnv()) throw new Error("测试事件仅写入 CloudBase 环境");
  if (!collectionReady) {
    const db = getCloudApp().database();
    collectionReady = Promise.resolve().then(() => db.createCollection(COLLECTION_NAME)).catch((err) => {
      if (!/exist|already|已存在/i.test(err?.message || "")) {
        console.warn(`[analytics] create ${COLLECTION_NAME} warning:`, err?.message || err);
      }
    });
  }
  await collectionReady;
}

export async function saveTestEvents(events) {
  await ensureCollection();
  const collection = getCloudApp().database().collection(COLLECTION_NAME);
  await Promise.all(events.map((event) => (
    collection.doc(event.event_id).set(event)
  )));
}

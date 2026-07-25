import { getApiKeysOrThrow } from "../config/env.mjs";

export function validateApiKeys(res) {
  try {
    return getApiKeysOrThrow();
  } catch (err) {
    res.status(500).json({ detail: err.message });
    return null;
  }
}

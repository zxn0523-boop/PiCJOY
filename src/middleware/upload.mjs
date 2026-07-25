import multer from "multer";

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

export const modelRenderUpload = upload.fields([
  { name: "file", maxCount: 1 },
  { name: "mood_reference", maxCount: 1 },
]);

export const facadeTransferUpload = upload.fields([
  { name: "file", maxCount: 1 },
  { name: "facade_reference", maxCount: 1 },
]);

export const taskUpload = upload.fields([
  { name: "file", maxCount: 1 },
  { name: "mood_reference", maxCount: 1 },
  { name: "facade_reference", maxCount: 1 },
]);

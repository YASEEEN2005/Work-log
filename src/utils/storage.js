import { UTApi, UTFile } from 'uploadthing/server';
import { config } from '../config.js';

const utapi = new UTApi({ token: config.UPLOADTHING_TOKEN });

export async function uploadImages(files = []) {
  if (!files || files.length === 0) return [];
  const utFiles = files.map(
    (f) => new UTFile([f.buffer], f.originalname, { type: f.mimetype })
  );
  const res = await utapi.uploadFiles(utFiles);
  const ok = res.filter((r) => r && r.data).map((r) => r.data);
  if (ok.length !== files.length) {
    if (ok.length > 0) {
      await utapi.deleteFiles(ok.map((d) => d.key)).catch(() => {});
    }
    const err = new Error('UPLOAD_FAILED');
    err.status = 502;
    throw err;
  }
  return ok.map((d) => ({ key: d.key, url: d.ufsUrl }));
}

export async function deleteUploadedKeys(keys = []) {
  if (!keys || keys.length === 0) return;
  await utapi.deleteFiles(keys).catch(() => {});
}

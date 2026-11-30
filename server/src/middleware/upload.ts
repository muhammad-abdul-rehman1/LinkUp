import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import multer from 'multer';
import { env } from '../config/env.js';
import { UPLOAD_DIR } from '../config/paths.js';
import { AppError } from '../utils/AppError.js';

// Allow-lists of MIME type → extension. The stored extension comes from this
// map (never from the user's file name), so the static server always serves
// files with a type we chose. SVG/HTML are deliberately absent: they can run scripts.
const IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
};

const DOCUMENT_TYPES: Record<string, string> = {
  'application/pdf': '.pdf',
  'text/plain': '.txt',
  'text/csv': '.csv',
  'application/zip': '.zip',
  'application/x-zip-compressed': '.zip',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.ms-excel': '.xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'application/vnd.ms-powerpoint': '.ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
};

const ALL_TYPES = { ...IMAGE_TYPES, ...DOCUMENT_TYPES };

export const IMAGE_EXTENSIONS = new Set(Object.values(IMAGE_TYPES));

export function isImageMime(mimeType: string): boolean {
  return mimeType in IMAGE_TYPES;
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  // Random, unguessable names: the URL is effectively the access key.
  filename: (_req, file, cb) => cb(null, `${randomUUID()}${ALL_TYPES[file.mimetype] ?? ''}`),
});

function createUploader(allowed: Record<string, string>, rejectMessage: string) {
  return multer({
    storage,
    limits: { fileSize: env.MAX_FILE_SIZE_BYTES, files: 1, fields: 10, fieldSize: 16 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (file.mimetype in allowed) cb(null, true);
      else cb(new AppError(400, rejectMessage));
    },
  });
}

export const uploadAttachment = createUploader(
  ALL_TYPES,
  'Unsupported file type. Allowed: JPG, PNG, GIF, WEBP, PDF, Word, Excel, PowerPoint, TXT, CSV and ZIP.',
);

export const uploadImage = createUploader(IMAGE_TYPES, 'Only JPG, PNG, GIF or WEBP images are allowed.');

export function publicUrl(file: Express.Multer.File): string {
  return `/uploads/${file.filename}`;
}

/** Best-effort removal of a file we stored. Only touches names inside UPLOAD_DIR. */
export function deleteUpload(url: string | null | undefined): void {
  if (!url?.startsWith('/uploads/')) return;
  const filePath = path.join(UPLOAD_DIR, path.basename(url));
  fs.promises.unlink(filePath).catch(() => undefined);
}

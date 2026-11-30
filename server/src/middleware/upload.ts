import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import multer from 'multer';
import { v2 as cloudinary } from 'cloudinary';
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

/**
 * Two storage back-ends:
 *  - Cloudinary when CLOUDINARY_URL is set (production: free hosts wipe their disk on restart).
 *    The SDK reads CLOUDINARY_URL from the environment by itself.
 *  - the local ./uploads folder otherwise (development).
 * Files get random, unguessable names either way: the URL is effectively the access key.
 */
const useCloudinary = Boolean(env.CLOUDINARY_URL);
export const storageBackend: 'cloudinary' | 'disk' = useCloudinary ? 'cloudinary' : 'disk';

const storage = useCloudinary
  ? multer.memoryStorage()
  : multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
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

function uploadToCloudinary(file: Express.Multer.File): Promise<string> {
  const image = isImageMime(file.mimetype);
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: 'linkup',
        // Documents are stored as "raw" files; their public id keeps the extension.
        resource_type: image ? 'image' : 'raw',
        public_id: image ? randomUUID() : `${randomUUID()}${ALL_TYPES[file.mimetype] ?? ''}`,
        overwrite: false,
      },
      (error, result) => (error || !result ? reject(error ?? new Error('Upload failed')) : resolve(result.secure_url)),
    );
    stream.end(file.buffer);
  });
}

/** Stores an uploaded file and returns the URL clients should use. */
export async function storeUpload(file: Express.Multer.File): Promise<string> {
  if (!useCloudinary) return `/uploads/${file.filename}`;
  try {
    return await uploadToCloudinary(file);
  } catch (err) {
    console.error('Cloudinary upload failed:', err);
    throw new AppError(502, "Couldn't store the file. Please try again.");
  }
}

/** Best-effort removal of a file we stored (local or Cloudinary). Never throws. */
export function deleteUpload(url: string | null | undefined): void {
  if (!url) return;
  if (url.startsWith('/uploads/')) {
    // basename() so a crafted URL can't point outside the uploads folder
    fs.promises.unlink(path.join(UPLOAD_DIR, path.basename(url))).catch(() => undefined);
    return;
  }
  // https://res.cloudinary.com/<cloud>/<image|raw>/upload/v123/linkup/<id>[.ext]
  const match = useCloudinary ? /res\.cloudinary\.com\/[^/]+\/(image|raw)\/upload\/(?:v\d+\/)?(linkup\/[^?#]+)$/.exec(url) : null;
  if (!match) return;
  const [, resourceType, file] = match as unknown as [string, 'image' | 'raw', string];
  const publicId = resourceType === 'image' ? file.replace(/\.[^/.]+$/, '') : file;
  cloudinary.uploader.destroy(publicId, { resource_type: resourceType }).catch(() => undefined);
}

// Mirrors the server's allow-list (server/src/middleware/upload.ts).
export const MAX_FILE_MB = 5;
export const MAX_FILE_BYTES = MAX_FILE_MB * 1024 * 1024;

export const IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

const DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/zip',
  'application/x-zip-compressed',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
];

export const ATTACHMENT_ACCEPT = [...IMAGE_MIME_TYPES, ...DOCUMENT_MIME_TYPES].join(',');
export const IMAGE_ACCEPT = IMAGE_MIME_TYPES.join(',');

export function isImage(mimeType: string): boolean {
  return IMAGE_MIME_TYPES.includes(mimeType);
}

/** Returns an error message, or null if the file can be uploaded. */
export function validateFile(file: File, { imagesOnly = false } = {}): string | null {
  const allowed = imagesOnly ? IMAGE_MIME_TYPES : [...IMAGE_MIME_TYPES, ...DOCUMENT_MIME_TYPES];
  if (!allowed.includes(file.type)) {
    return imagesOnly
      ? 'Please choose a JPG, PNG, GIF or WEBP image.'
      : 'Unsupported file type. Allowed: images, PDF, Word, Excel, PowerPoint, TXT, CSV and ZIP.';
  }
  if (file.size > MAX_FILE_BYTES) return `File is too large (max ${MAX_FILE_MB} MB).`;
  return null;
}

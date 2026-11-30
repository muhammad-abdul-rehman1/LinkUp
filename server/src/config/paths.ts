import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Resolves to /server whether running from src/ (tsx) or dist/ (compiled).
export const SERVER_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const UPLOAD_DIR = path.join(SERVER_ROOT, 'uploads');

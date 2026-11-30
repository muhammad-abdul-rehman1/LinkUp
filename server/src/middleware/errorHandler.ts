import fs from 'node:fs';
import type { ErrorRequestHandler } from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

/**
 * Turns every thrown error into a JSON response. Known errors keep their
 * status and message; anything unexpected is logged and returned as a
 * generic 500 so internals never leak to the client.
 */
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  // If the request failed after multer stored a file, don't leave it orphaned.
  // (memory storage — used with Cloudinary — has no path.)
  if (req.file?.path) fs.promises.unlink(req.file.path).catch(() => undefined);

  if (res.headersSent) return;

  const send = (status: number, message: string, details?: unknown, code?: string) =>
    res.status(status).json({ message, ...(code ? { code } : {}), ...(details === undefined ? {} : { details }) });

  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({ path: issue.path.map(String).join('.'), message: issue.message }));
    return send(400, details[0]?.message ?? 'Invalid input', details);
  }
  if (err instanceof AppError) return send(err.status, err.message, err.details, err.code);

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') return send(413, `File is too large (max ${env.MAX_FILE_SIZE_MB} MB)`);
    if (err.code === 'LIMIT_UNEXPECTED_FILE') return send(400, 'Unexpected file field');
    return send(400, err.message);
  }

  if (err instanceof mongoose.Error.CastError) return send(400, 'Invalid id');
  if (err instanceof mongoose.Error.ValidationError) {
    return send(400, Object.values(err.errors)[0]?.message ?? 'Invalid data');
  }
  if ((err as { code?: number }).code === 11000) return send(409, 'That record already exists');

  // Errors raised by express.json() for bad bodies
  const type = (err as { type?: string }).type;
  if (type === 'entity.parse.failed') return send(400, 'Malformed JSON body');
  if (type === 'entity.too.large') return send(413, 'Request body is too large');

  console.error('Unhandled error:', err);
  return send(500, 'Something went wrong. Please try again.');
};

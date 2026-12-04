import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { env } from '../config/env';
import { AppError, badRequest } from '../lib/errors';

const maxBytes = Math.floor(env.MAX_UPLOAD_MB * 1024 * 1024);

// Files are held in memory (capped by the size limit), validated, then handed
// to the storage layer. Exactly one file, in the form field called "file".
const parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxBytes, files: 1, fields: 5, parts: 10 },
}).single('file');

export function uploadSingleFile(req: Request, res: Response, next: NextFunction) {
  parser(req, res, (err?: unknown) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(new AppError(413, 'FILE_TOO_LARGE', `File is too large. Maximum size is ${env.MAX_UPLOAD_MB} MB.`));
      }
      return next(badRequest('INVALID_UPLOAD', 'Upload exactly one file in the "file" field.'));
    }
    next(err);
  });
}

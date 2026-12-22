import { NextFunction, Request, RequestHandler, Response } from 'express';
import multer from 'multer';
import { AppError } from '../utils/AppError';
import { MAX_DOCTOR_PHOTO_BYTES } from '../utils/doctorPhoto';

const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_DOCTOR_PHOTO_BYTES,
    files: 1,
    fields: 25,
    fieldSize: 64 * 1024,
  },
});

const singlePhoto = photoUpload.single('photo');

/**
 * Accepts an optional multipart `photo` field alongside regular doctor fields.
 * Non-multipart requests (plain JSON) pass straight through unchanged.
 * File bytes stay in memory until Zod validation succeeds and the controller
 * writes them to disk, so rejected requests never leave orphaned files.
 */
export const doctorPhotoUpload: RequestHandler = (req: Request, res: Response, next: NextFunction) => {
  singlePhoto(req, res, (error: unknown) => {
    if (!error) {
      next();
      return;
    }
    if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        next(
          new AppError(413, 'FILE_TOO_LARGE', 'Doctor photo must be 2 MB or smaller.', [
            { field: 'photo', message: 'Maximum file size is 2 MB.' },
          ]),
        );
        return;
      }
      next(
        new AppError(422, 'INVALID_PHOTO_UPLOAD', 'The photo upload could not be processed.', [
          { field: 'photo', message: 'Attach a single image using the "photo" field (JPEG, PNG or WebP, max 2 MB).' },
        ]),
      );
      return;
    }
    next(error);
  });
};

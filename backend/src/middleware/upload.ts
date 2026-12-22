import { NextFunction, Request, RequestHandler, Response } from 'express';
import multer from 'multer';
import { AppError } from '../utils/AppError';
import { MAX_PROFILE_PHOTO_BYTES } from '../utils/profilePhoto';

function createPhotoUpload(fieldLabel: string): RequestHandler {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_PROFILE_PHOTO_BYTES,
      files: 1,
      fields: 40,
      fieldSize: 64 * 1024,
    },
  });
  const singlePhoto = upload.single('photo');

  /**
   * Accepts an optional multipart `photo` field alongside regular fields.
   * Non-multipart requests (plain JSON) pass straight through unchanged.
   * File bytes stay in memory until Zod validation succeeds and the service
   * writes them to disk, so rejected requests never leave orphaned files.
   */
  return (req: Request, res: Response, next: NextFunction) => {
    singlePhoto(req, res, (error: unknown) => {
      if (!error) {
        next();
        return;
      }
      if (error instanceof multer.MulterError) {
        if (error.code === 'LIMIT_FILE_SIZE') {
          next(
            new AppError(413, 'FILE_TOO_LARGE', `${fieldLabel} must be 5 MB or smaller.`, [
              { field: 'photo', message: 'Maximum file size is 5 MB.' },
            ]),
          );
          return;
        }
        next(
          new AppError(422, 'INVALID_PHOTO_UPLOAD', 'The photo upload could not be processed.', [
            { field: 'photo', message: `Attach a single image using the "photo" field (JPEG, PNG or WebP, max 5 MB).` },
          ]),
        );
        return;
      }
      next(error);
    });
  };
}

export const doctorPhotoUpload: RequestHandler = createPhotoUpload('Doctor photo');
export const patientPhotoUpload: RequestHandler = createPhotoUpload('Patient photo');
export const userPhotoUpload: RequestHandler = createPhotoUpload('Profile photo');

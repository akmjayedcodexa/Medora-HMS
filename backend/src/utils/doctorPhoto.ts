import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { DOCTOR_PHOTO_DIR, DOCTOR_PHOTO_URL_PREFIX, ensureUploadDirs } from '../config/uploads';
import { AppError } from './AppError';

export const MAX_DOCTOR_PHOTO_BYTES = 2 * 1024 * 1024;
export type DoctorPhotoType = 'jpeg' | 'png' | 'webp';

const EXTENSIONS: Record<DoctorPhotoType, string> = { jpeg: 'jpg', png: 'png', webp: 'webp' };
const MIME_FOR_TYPE: Record<DoctorPhotoType, string> = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const MANAGED_PATH_PATTERN = /^\/uploads\/doctors\/doctor-[0-9a-f-]{36}\.(jpg|png|webp)$/i;

export interface UploadedPhotoFile {
  buffer: Buffer;
  mimetype: string;
  size: number;
  originalname?: string;
}

/** Detect the real image type from file signatures instead of trusting the client. */
export function detectDoctorPhotoType(buffer: Buffer): DoctorPhotoType | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpeg';
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

export function validateDoctorPhoto(file: UploadedPhotoFile): DoctorPhotoType {
  if (file.buffer.length > MAX_DOCTOR_PHOTO_BYTES || file.size > MAX_DOCTOR_PHOTO_BYTES) {
    throw new AppError(413, 'FILE_TOO_LARGE', 'Doctor photo must be 2 MB or smaller.', [
      { field: 'photo', message: 'Maximum file size is 2 MB.' },
    ]);
  }
  if (file.buffer.length === 0) {
    throw new AppError(422, 'INVALID_PHOTO_TYPE', 'The uploaded photo is empty.', [
      { field: 'photo', message: 'Choose a non-empty JPEG, PNG or WebP image.' },
    ]);
  }
  const type = detectDoctorPhotoType(file.buffer);
  // The declared MIME type must agree with the real file signature.
  if (!type || file.mimetype.toLowerCase() !== MIME_FOR_TYPE[type]) {
    throw new AppError(422, 'INVALID_PHOTO_TYPE', 'Photo must be a JPEG, PNG or WebP image.', [
      { field: 'photo', message: 'Upload a JPEG, PNG or WebP image (max 2 MB).' },
    ]);
  }
  return type;
}

/** Validate and save an uploaded photo under a unique, server-generated filename. */
export async function saveDoctorPhoto(file: UploadedPhotoFile): Promise<string> {
  const type = validateDoctorPhoto(file);
  ensureUploadDirs();
  const filename = `doctor-${crypto.randomUUID()}.${EXTENSIONS[type]}`;
  const target = path.join(DOCTOR_PHOTO_DIR, filename);
  await fs.promises.writeFile(target, file.buffer, { flag: 'wx', mode: 0o640 });
  return `${DOCTOR_PHOTO_URL_PREFIX}${filename}`;
}

/** True only for uploads created by saveDoctorPhoto (seeded demo files are preserved). */
export function isManagedDoctorPhotoPath(photoPath: string | null | undefined): boolean {
  return Boolean(photoPath && MANAGED_PATH_PATTERN.test(photoPath));
}

/** Remove a previously uploaded photo from disk (best-effort, safe path-checked). */
export async function deleteManagedDoctorPhoto(photoPath: string | null | undefined): Promise<void> {
  if (!isManagedDoctorPhotoPath(photoPath)) return;
  const filename = path.basename(photoPath as string);
  const target = path.resolve(DOCTOR_PHOTO_DIR, filename);
  if (path.dirname(target) !== path.resolve(DOCTOR_PHOTO_DIR)) return;
  try {
    await fs.promises.unlink(target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      // eslint-disable-next-line no-console
      console.warn(`Could not delete old doctor photo ${filename}:`, (error as Error).message);
    }
  }
}

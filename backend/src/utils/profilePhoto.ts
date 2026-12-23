import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import sharp, { type Metadata } from 'sharp';
import {
  DOCTOR_PHOTO_DIR,
  DOCTOR_PHOTO_URL_PREFIX,
  PATIENT_PHOTO_DIR,
  PATIENT_PHOTO_URL_PREFIX,
  USER_PHOTO_DIR,
  USER_PHOTO_URL_PREFIX,
  ensureUploadDirs,
} from '../config/uploads';
import { AppError } from './AppError';

export const MAX_PROFILE_PHOTO_BYTES = 5 * 1024 * 1024;
/** Hard limits that guard image decoding against decompression bombs and excessive CPU/memory use. */
export const MAX_PROFILE_PHOTO_DIMENSION = 8192;
export const MAX_PROFILE_PHOTO_PIXELS = 40_000_000;
/** Accepted uploads are decoded, center-cropped and re-encoded as stripped 512×512 JPEGs. */
export const PROFILE_PHOTO_OUTPUT_SIZE = 512;
export const PROFILE_PHOTO_OUTPUT_MIME = 'image/jpeg';
export type ProfilePhotoKind = 'doctor' | 'patient' | 'user';
export type ProfilePhotoType = 'jpeg' | 'png' | 'webp';

const EXTENSIONS: Record<ProfilePhotoType, string> = { jpeg: 'jpg', png: 'png', webp: 'webp' };
const MIME_FOR_TYPE: Record<ProfilePhotoType, string> = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const MIME_BY_EXTENSION: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

interface PhotoStorage {
  dir: string;
  urlPrefix: string;
  filenamePrefix: string;
  managedPattern: RegExp;
  /** Optional read-only seeded asset pattern (never deleted or overwritten). */
  seededPattern?: RegExp;
  label: string;
}

const STORAGE: Record<ProfilePhotoKind, PhotoStorage> = {
  doctor: {
    dir: DOCTOR_PHOTO_DIR,
    urlPrefix: DOCTOR_PHOTO_URL_PREFIX,
    filenamePrefix: 'doctor',
    managedPattern: /^\/uploads\/doctors\/doctor-[0-9a-f-]{36}\.(jpg|png|webp)$/i,
    seededPattern: /^\/uploads\/doctors\/demo-DOC-\d{4}\.png$/,
    label: 'Doctor photo',
  },
  patient: {
    dir: PATIENT_PHOTO_DIR,
    urlPrefix: PATIENT_PHOTO_URL_PREFIX,
    filenamePrefix: 'patient',
    managedPattern: /^\/uploads\/patients\/patient-[0-9a-f-]{36}\.(jpg|png|webp)$/i,
    label: 'Patient photo',
  },
  user: {
    dir: USER_PHOTO_DIR,
    urlPrefix: USER_PHOTO_URL_PREFIX,
    filenamePrefix: 'user',
    managedPattern: /^\/uploads\/users\/user-[0-9a-f-]{36}\.(jpg|png|webp)$/i,
    label: 'Profile photo',
  },
};

export interface UploadedPhotoFile {
  buffer: Buffer;
  mimetype: string;
  size: number;
  originalname?: string;
}

function invalidPhotoError(label: string): AppError {
  return new AppError(422, 'INVALID_PHOTO_TYPE', `${label} must be a valid, readable JPEG, PNG or WebP image.`, [
    { field: 'photo', message: 'Upload a valid, readable JPEG, PNG or WebP image (max 5 MB).' },
  ]);
}

function dimensionsError(label: string): AppError {
  return new AppError(
    422,
    'IMAGE_DIMENSIONS_TOO_LARGE',
    `${label} dimensions are too large. Use an image up to ${MAX_PROFILE_PHOTO_DIMENSION}×${MAX_PROFILE_PHOTO_DIMENSION} pixels (max 40 megapixels).`,
    [{ field: 'photo', message: 'Choose a smaller image (max 8192×8192 pixels and 40 megapixels).' }],
  );
}

function mapSharpError(error: unknown, label: string): AppError {
  if (error instanceof AppError) return error;
  const message = error instanceof Error ? error.message.toLowerCase() : '';
  if (message.includes('pixel limit') || message.includes('exceeds limit') || message.includes('too large')) {
    return dimensionsError(label);
  }
  return invalidPhotoError(label);
}

/** Detect the real image type from file signatures instead of trusting the client. */
export function detectProfilePhotoType(buffer: Buffer): ProfilePhotoType | null {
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

function requireUploadBasics(file: UploadedPhotoFile, label: string): ProfilePhotoType {
  if (file.buffer.length > MAX_PROFILE_PHOTO_BYTES || file.size > MAX_PROFILE_PHOTO_BYTES) {
    throw new AppError(413, 'FILE_TOO_LARGE', `${label} must be 5 MB or smaller.`, [
      { field: 'photo', message: 'Maximum file size is 5 MB.' },
    ]);
  }
  if (file.buffer.length === 0) {
    throw new AppError(422, 'INVALID_PHOTO_TYPE', `The uploaded ${label.toLowerCase()} is empty.`, [
      { field: 'photo', message: 'Choose a non-empty JPEG, PNG or WebP image.' },
    ]);
  }
  const type = detectProfilePhotoType(file.buffer);
  // The declared MIME type must agree with the real file signature.
  if (!type || (file.mimetype ?? '').toLowerCase() !== MIME_FOR_TYPE[type]) {
    throw invalidPhotoError(label);
  }
  return type;
}

interface OptimizedPhoto {
  type: ProfilePhotoType;
  buffer: Buffer;
}

async function decodeAndOptimizePhoto(file: UploadedPhotoFile, label: string): Promise<OptimizedPhoto> {
  const type = requireUploadBasics(file, label);
  const decodeOptions = {
    failOn: 'warning' as const,
    limitInputPixels: MAX_PROFILE_PHOTO_PIXELS,
    sequentialRead: true,
  };

  // Read metadata first so oversized images are rejected before a full decode.
  let metadata: Metadata;
  try {
    metadata = await sharp(file.buffer, decodeOptions).metadata();
  } catch (error) {
    throw mapSharpError(error, label);
  }
  if (!metadata.format || metadata.format !== type || !metadata.width || !metadata.height) {
    throw invalidPhotoError(label);
  }
  if (metadata.width > MAX_PROFILE_PHOTO_DIMENSION || metadata.height > MAX_PROFILE_PHOTO_DIMENSION) {
    throw dimensionsError(label);
  }
  if (metadata.width * metadata.height > MAX_PROFILE_PHOTO_PIXELS) {
    throw dimensionsError(label);
  }

  // Full decode + square resize + re-encode. Sharp strips EXIF/IPTC/XMP/GPS by default
  // unless withMetadata() is requested; flatten removes alpha before JPEG encoding.
  try {
    const { data, info } = await sharp(file.buffer, decodeOptions)
      .rotate()
      .resize(PROFILE_PHOTO_OUTPUT_SIZE, PROFILE_PHOTO_OUTPUT_SIZE, {
        fit: 'cover',
        position: 'centre',
        withoutEnlargement: false,
      })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 85, mozjpeg: true, chromaSubsampling: '4:2:0' })
      .toBuffer({ resolveWithObject: true });
    if (!data.length || info.format !== 'jpeg' || info.width !== PROFILE_PHOTO_OUTPUT_SIZE || info.height !== PROFILE_PHOTO_OUTPUT_SIZE) {
      throw invalidPhotoError(label);
    }
    return { type, buffer: data };
  } catch (error) {
    throw mapSharpError(error, label);
  }
}

/** Validate and fully decode an uploaded image. Rejects spoofed, truncated or oversized images. */
export async function validateProfilePhoto(file: UploadedPhotoFile, label = 'Profile photo'): Promise<ProfilePhotoType> {
  const optimized = await decodeAndOptimizePhoto(file, label);
  return optimized.type;
}

/** Validate, decode and save an uploaded photo under a unique, server-generated filename. */
export async function saveProfilePhoto(kind: ProfilePhotoKind, file: UploadedPhotoFile): Promise<string> {
  const storage = STORAGE[kind];
  const optimized = await decodeAndOptimizePhoto(file, storage.label);
  ensureUploadDirs();
  // Re-encoded output is always JPEG regardless of the accepted source format.
  const filename = `${storage.filenamePrefix}-${crypto.randomUUID()}.${EXTENSIONS.jpeg}`;
  const target = path.join(storage.dir, filename);
  try {
    await fs.promises.writeFile(target, optimized.buffer, { flag: 'wx', mode: 0o640 });
  } catch (error) {
    await fs.promises.unlink(target).catch(() => undefined);
    throw error;
  }
  return `${storage.urlPrefix}${filename}`;
}

/** True only for uploads created by saveProfilePhoto (seeded demo files are preserved). */
export function isManagedProfilePhotoPath(kind: ProfilePhotoKind, photoPath: string | null | undefined): boolean {
  return Boolean(photoPath && STORAGE[kind].managedPattern.test(photoPath));
}

/** True for managed uploads plus read-only bundled demo assets that may be served. */
export function isServableProfilePhotoPath(kind: ProfilePhotoKind, photoPath: string | null | undefined): boolean {
  if (!photoPath) return false;
  const storage = STORAGE[kind];
  return storage.managedPattern.test(photoPath) || Boolean(storage.seededPattern?.test(photoPath));
}

/** Resolve a stored photo reference to a path guaranteed to stay inside its upload directory. */
export function resolveProfilePhotoFile(kind: ProfilePhotoKind, photoPath: string | null | undefined): { absolutePath: string; mimeType: string } | null {
  if (!isServableProfilePhotoPath(kind, photoPath)) return null;
  const storage = STORAGE[kind];
  const filename = path.basename(photoPath as string);
  const dir = path.resolve(storage.dir);
  const target = path.resolve(dir, filename);
  if (path.dirname(target) !== dir) return null;
  const extension = path.extname(filename).slice(1).toLowerCase();
  const mimeType = MIME_BY_EXTENSION[extension];
  if (!mimeType) return null;
  return { absolutePath: target, mimeType };
}

/** Remove a previously uploaded photo from disk (best-effort, safe path-checked, never demo assets). */
export async function deleteManagedProfilePhoto(kind: ProfilePhotoKind, photoPath: string | null | undefined): Promise<void> {
  if (!isManagedProfilePhotoPath(kind, photoPath)) return;
  const storage = STORAGE[kind];
  const filename = path.basename(photoPath as string);
  const target = path.resolve(storage.dir, filename);
  if (path.dirname(target) !== path.resolve(storage.dir)) return;
  try {
    await fs.promises.unlink(target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      // eslint-disable-next-line no-console
      console.warn(`Could not delete old ${kind} photo ${filename}:`, (error as Error).message);
    }
  }
}

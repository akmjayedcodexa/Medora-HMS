import fs from 'fs';
import path from 'path';
import { env } from './env';

/**
 * Persistent upload directory. Relative to the backend package so the same
 * files are served by both `tsx watch src/server.ts` and `node dist/server.js`.
 * Tests use an isolated directory that is cleaned up separately.
 */
const defaultRoot = env.isTest
  ? path.resolve(__dirname, '../../uploads-test')
  : path.resolve(__dirname, '../../uploads');

export const UPLOAD_ROOT = process.env.UPLOAD_ROOT ? path.resolve(process.env.UPLOAD_ROOT) : defaultRoot;
export const DOCTOR_PHOTO_SUBDIR = 'doctors';
export const DOCTOR_PHOTO_DIR = path.join(UPLOAD_ROOT, DOCTOR_PHOTO_SUBDIR);
export const DOCTOR_PHOTO_URL_PREFIX = '/uploads/doctors/';

export function ensureUploadDirs(): void {
  fs.mkdirSync(DOCTOR_PHOTO_DIR, { recursive: true });
}

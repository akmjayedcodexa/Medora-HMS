import path from 'path';
import sharp from 'sharp';
import { AppError } from '../../src/utils/AppError';
import { DOCTOR_PHOTO_DIR, PATIENT_PHOTO_DIR, USER_PHOTO_DIR } from '../../src/config/uploads';
import {
  MAX_PROFILE_PHOTO_BYTES,
  MAX_PROFILE_PHOTO_DIMENSION,
  PROFILE_PHOTO_OUTPUT_SIZE,
  deleteManagedProfilePhoto,
  detectProfilePhotoType,
  isManagedProfilePhotoPath,
  isServableProfilePhotoPath,
  resolveProfilePhotoFile,
  saveProfilePhoto,
  validateProfilePhoto,
} from '../../src/utils/profilePhoto';

let PNG: Buffer;
let JPEG: Buffer;
let WEBP: Buffer;
let TRUNCATED_PNG: Buffer;
let OVERSIZED_DIMENSIONS: Buffer;

beforeAll(async () => {
  PNG = await sharp({ create: { width: 32, height: 32, channels: 4, background: { r: 20, g: 140, b: 120, alpha: 1 } } }).png().toBuffer();
  JPEG = await sharp({ create: { width: 32, height: 32, channels: 3, background: { r: 200, g: 80, b: 40 } } }).jpeg().toBuffer();
  WEBP = await sharp({ create: { width: 32, height: 32, channels: 3, background: { r: 60, g: 90, b: 200 } } }).webp().toBuffer();
  // Valid PNG signature but incomplete/corrupted body.
  TRUNCATED_PNG = PNG.subarray(0, 24);
  OVERSIZED_DIMENSIONS = await sharp({ create: { width: MAX_PROFILE_PHOTO_DIMENSION + 1, height: 2, channels: 3, background: { r: 1, g: 2, b: 3 } } })
    .png()
    .toBuffer();
});

async function expectPhotoError(fn: () => Promise<unknown>, status: number, code: string) {
  try {
    await fn();
    throw new Error('Expected validation error');
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).statusCode).toBe(status);
    expect((error as AppError).code).toBe(code);
  }
}

describe('Universal profile photo utilities', () => {
  test('detects real image signatures and rejects unsupported payloads', () => {
    expect(detectProfilePhotoType(PNG)).toBe('png');
    expect(detectProfilePhotoType(JPEG)).toBe('jpeg');
    expect(detectProfilePhotoType(WEBP)).toBe('webp');
    expect(detectProfilePhotoType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(detectProfilePhotoType(Buffer.alloc(0))).toBeNull();
  });

  test('decodes valid JPEG, PNG and WebP uploads and rejects spoofed, corrupted and oversized files', async () => {
    expect(await validateProfilePhoto({ buffer: PNG, size: PNG.length, mimetype: 'image/png' })).toBe('png');
    expect(await validateProfilePhoto({ buffer: JPEG, size: JPEG.length, mimetype: 'image/jpeg' })).toBe('jpeg');
    expect(await validateProfilePhoto({ buffer: WEBP, size: WEBP.length, mimetype: 'image/webp' })).toBe('webp');

    await expectPhotoError(() => validateProfilePhoto({ buffer: PNG, size: PNG.length, mimetype: 'image/jpeg' }), 422, 'INVALID_PHOTO_TYPE');
    await expectPhotoError(() => validateProfilePhoto({ buffer: Buffer.from('not-an-image'), size: 12, mimetype: 'image/png' }), 422, 'INVALID_PHOTO_TYPE');
    // A file with a valid PNG signature but incomplete/truncated body must be rejected.
    await expectPhotoError(
      () => validateProfilePhoto({ buffer: TRUNCATED_PNG, size: TRUNCATED_PNG.length, mimetype: 'image/png' }),
      422,
      'INVALID_PHOTO_TYPE',
    );
    // An executable/SVG payload with an image extension and MIME is never accepted.
    await expectPhotoError(
      () => validateProfilePhoto({ buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), size: 69, mimetype: 'image/png' }),
      422,
      'INVALID_PHOTO_TYPE',
    );

    const oversized = Buffer.alloc(MAX_PROFILE_PHOTO_BYTES + 1, 1);
    oversized[0] = 0xff;
    oversized[1] = 0xd8;
    oversized[2] = 0xff;
    await expectPhotoError(
      () => validateProfilePhoto({ buffer: oversized, size: oversized.length, mimetype: 'image/jpeg' }),
      413,
      'FILE_TOO_LARGE',
    );
    expect(MAX_PROFILE_PHOTO_BYTES).toBe(5 * 1024 * 1024);

    // Unreasonable dimensions are rejected before writing any file.
    await expectPhotoError(
      () => validateProfilePhoto({ buffer: OVERSIZED_DIMENSIONS, size: OVERSIZED_DIMENSIONS.length, mimetype: 'image/png' }),
      422,
      'IMAGE_DIMENSIONS_TOO_LARGE',
    );
  });

  test('re-encodes uploads to 512×512 JPEG, strips metadata and removes only unreferenced managed files', async () => {
    const patientPath = await saveProfilePhoto('patient', { buffer: PNG, size: PNG.length, mimetype: 'image/png' });
    const userPath = await saveProfilePhoto('user', { buffer: JPEG, size: JPEG.length, mimetype: 'image/jpeg' });
    const doctorPath = await saveProfilePhoto('doctor', { buffer: WEBP, size: WEBP.length, mimetype: 'image/webp' });
    expect(patientPath).toMatch(/^\/uploads\/patients\/patient-[0-9a-f-]{36}\.jpg$/);
    expect(userPath).toMatch(/^\/uploads\/users\/user-[0-9a-f-]{36}\.jpg$/);
    expect(doctorPath).toMatch(/^\/uploads\/doctors\/doctor-[0-9a-f-]{36}\.jpg$/);

    const patientFile = resolveProfilePhotoFile('patient', patientPath);
    expect(patientFile).not.toBeNull();
    expect(patientFile?.mimeType).toBe('image/jpeg');
    expect(path.dirname(patientFile?.absolutePath ?? '')).toBe(path.resolve(PATIENT_PHOTO_DIR));
    const outputMeta = await sharp(patientFile?.absolutePath as string).metadata();
    expect(outputMeta.format).toBe('jpeg');
    expect(outputMeta.width).toBe(PROFILE_PHOTO_OUTPUT_SIZE);
    expect(outputMeta.height).toBe(PROFILE_PHOTO_OUTPUT_SIZE);
    expect(outputMeta.exif).toBeUndefined();

    expect(resolveProfilePhotoFile('user', userPath)?.mimeType).toBe('image/jpeg');
    expect(resolveProfilePhotoFile('doctor', doctorPath)?.mimeType).toBe('image/jpeg');

    // Cross-kind and traversal attempts are rejected, and seeded demo assets remain readable for doctors only.
    expect(isManagedProfilePhotoPath('patient', userPath)).toBe(false);
    expect(resolveProfilePhotoFile('patient', '/uploads/patients/../../.env')).toBeNull();
    expect(resolveProfilePhotoFile('patient', 'https://example.com/patient.png')).toBeNull();
    expect(isServableProfilePhotoPath('doctor', '/uploads/doctors/demo-DOC-1001.png')).toBe(true);
    expect(isServableProfilePhotoPath('patient', '/uploads/doctors/demo-DOC-1001.png')).toBe(false);
    expect(resolveProfilePhotoFile('doctor', '/uploads/doctors/demo-DOC-1001.png')?.absolutePath).toBe(path.resolve(DOCTOR_PHOTO_DIR, 'demo-DOC-1001.png'));

    // Legacy managed extensions remain servable so previously uploaded valid photos keep working.
    expect(isServableProfilePhotoPath('patient', '/uploads/patients/patient-4d8f4a2e-6c6c-4d3e-9d30-9f1f3f7a2b1c.png')).toBe(true);
    expect(isManagedProfilePhotoPath('patient', '/uploads/patients/patient-4d8f4a2e-6c6c-4d3e-9d30-9f1f3f7a2b1c.png')).toBe(true);

    await deleteManagedProfilePhoto('patient', patientPath);
    expect(require('fs').existsSync(patientFile?.absolutePath as string)).toBe(false);
    await deleteManagedProfilePhoto('user', userPath);
    await deleteManagedProfilePhoto('doctor', doctorPath);
    // Seeded demo assets are never considered managed/deletable.
    expect(isManagedProfilePhotoPath('doctor', '/uploads/doctors/demo-DOC-1001.png')).toBe(false);
    await expect(deleteManagedProfilePhoto('doctor', '/uploads/doctors/demo-DOC-1001.png')).resolves.toBeUndefined();
  });
});

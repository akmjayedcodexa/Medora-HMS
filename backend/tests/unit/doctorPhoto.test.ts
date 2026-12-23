import sharp from 'sharp';
import { AppError } from '../../src/utils/AppError';
import {
  detectDoctorPhotoType,
  isManagedDoctorPhotoPath,
  MAX_DOCTOR_PHOTO_BYTES,
  validateDoctorPhoto,
} from '../../src/utils/doctorPhoto';

async function expectPhotoError(fn: () => Promise<unknown>, statusCode: number, code: string) {
  try {
    await fn();
    throw new Error('Expected photo validation to throw');
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).statusCode).toBe(statusCode);
    expect((error as AppError).code).toBe(code);
  }
}

let PNG: Buffer;
let JPEG: Buffer;
let WEBP: Buffer;

beforeAll(async () => {
  PNG = await sharp({ create: { width: 24, height: 24, channels: 4, background: { r: 10, g: 120, b: 90, alpha: 1 } } }).png().toBuffer();
  JPEG = await sharp({ create: { width: 24, height: 24, channels: 3, background: { r: 200, g: 80, b: 40 } } }).jpeg().toBuffer();
  WEBP = await sharp({ create: { width: 24, height: 24, channels: 3, background: { r: 60, g: 90, b: 200 } } }).webp().toBuffer();
});

describe('Doctor photo validation', () => {
  test('detects supported image types from their file signatures', () => {
    expect(detectDoctorPhotoType(PNG)).toBe('png');
    expect(detectDoctorPhotoType(JPEG)).toBe('jpeg');
    expect(detectDoctorPhotoType(WEBP)).toBe('webp');
  });

  test('rejects unsupported, empty and spoofed image payloads', () => {
    expect(detectDoctorPhotoType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(detectDoctorPhotoType(Buffer.from('GIF89a'))).toBeNull();
    expect(detectDoctorPhotoType(Buffer.alloc(0))).toBeNull();
    expect(detectDoctorPhotoType(Buffer.from('not really a png'))).toBeNull();
  });

  test('accepts JPEG, PNG and WebP uploads with matching MIME types', async () => {
    expect(await validateDoctorPhoto({ buffer: PNG, size: PNG.length, mimetype: 'image/png' })).toBe('png');
    expect(await validateDoctorPhoto({ buffer: JPEG, size: JPEG.length, mimetype: 'image/jpeg' })).toBe('jpeg');
    expect(await validateDoctorPhoto({ buffer: WEBP, size: WEBP.length, mimetype: 'image/webp' })).toBe('webp');
  });

  test('rejects a MIME type that does not match the real file signature and corrupted files', async () => {
    await expectPhotoError(() => validateDoctorPhoto({ buffer: PNG, size: PNG.length, mimetype: 'image/jpeg' }), 422, 'INVALID_PHOTO_TYPE');
    await expectPhotoError(() => validateDoctorPhoto({ buffer: JPEG, size: JPEG.length, mimetype: 'image/png' }), 422, 'INVALID_PHOTO_TYPE');
    await expectPhotoError(() => validateDoctorPhoto({ buffer: Buffer.from('hello'), size: 5, mimetype: 'image/png' }), 422, 'INVALID_PHOTO_TYPE');
    await expectPhotoError(() => validateDoctorPhoto({ buffer: Buffer.alloc(0), size: 0, mimetype: 'image/png' }), 422, 'INVALID_PHOTO_TYPE');
    await expectPhotoError(
      () => validateDoctorPhoto({ buffer: PNG.subarray(0, 24), size: 24, mimetype: 'image/png' }),
      422,
      'INVALID_PHOTO_TYPE',
    );
  });

  test('rejects files larger than 5 MB with 413', async () => {
    const oversized = Buffer.alloc(MAX_DOCTOR_PHOTO_BYTES + 1, 0xff);
    oversized[0] = 0xff;
    oversized[1] = 0xd8;
    oversized[2] = 0xff;
    await expectPhotoError(
      () => validateDoctorPhoto({ buffer: oversized, size: oversized.length, mimetype: 'image/jpeg' }),
      413,
      'FILE_TOO_LARGE',
    );
  });

  test('only server-generated upload paths are considered managed files', () => {
    expect(isManagedDoctorPhotoPath('/uploads/doctors/doctor-4d8f4a2e-6c6c-4d3e-9d30-9f1f3f7a2b1c.png')).toBe(true);
    expect(isManagedDoctorPhotoPath('/uploads/doctors/doctor-4d8f4a2e-6c6c-4d3e-9d30-9f1f3f7a2b1c.jpg')).toBe(true);
    expect(isManagedDoctorPhotoPath('/uploads/doctors/demo-DOC-1001.png')).toBe(false);
    expect(isManagedDoctorPhotoPath('/uploads/doctors/../../.env')).toBe(false);
    expect(isManagedDoctorPhotoPath('https://example.com/doctor-4d8f4a2e-6c6c-4d3e-9d30-9f1f3f7a2b1c.png')).toBe(false);
    expect(isManagedDoctorPhotoPath(null)).toBe(false);
    expect(isManagedDoctorPhotoPath('')).toBe(false);
  });
});

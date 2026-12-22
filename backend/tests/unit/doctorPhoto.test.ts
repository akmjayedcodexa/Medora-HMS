import { AppError } from '../../src/utils/AppError';
import {
  detectDoctorPhotoType,
  isManagedDoctorPhotoPath,
  MAX_DOCTOR_PHOTO_BYTES,
  validateDoctorPhoto,
} from '../../src/utils/doctorPhoto';

function expectPhotoError(fn: () => unknown, statusCode: number, code: string) {
  try {
    fn();
    throw new Error('Expected photo validation to throw');
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).statusCode).toBe(statusCode);
    expect((error as AppError).code).toBe(code);
  }
}

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32, 0x11)]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x20, 0, 0, 0]), Buffer.from('WEBPVP8 '), Buffer.alloc(24, 0x22)]);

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

  test('accepts JPEG, PNG and WebP uploads with matching MIME types', () => {
    expect(validateDoctorPhoto({ buffer: PNG, size: PNG.length, mimetype: 'image/png' })).toBe('png');
    expect(validateDoctorPhoto({ buffer: JPEG, size: JPEG.length, mimetype: 'image/jpeg' })).toBe('jpeg');
    expect(validateDoctorPhoto({ buffer: WEBP, size: WEBP.length, mimetype: 'image/webp' })).toBe('webp');
  });

  test('rejects a MIME type that does not match the real file signature', () => {
    expectPhotoError(() => validateDoctorPhoto({ buffer: PNG, size: PNG.length, mimetype: 'image/jpeg' }), 422, 'INVALID_PHOTO_TYPE');
    expectPhotoError(() => validateDoctorPhoto({ buffer: JPEG, size: JPEG.length, mimetype: 'image/png' }), 422, 'INVALID_PHOTO_TYPE');
    expectPhotoError(() => validateDoctorPhoto({ buffer: Buffer.from('hello'), size: 5, mimetype: 'image/png' }), 422, 'INVALID_PHOTO_TYPE');
    expectPhotoError(() => validateDoctorPhoto({ buffer: Buffer.alloc(0), size: 0, mimetype: 'image/png' }), 422, 'INVALID_PHOTO_TYPE');
  });

  test('rejects files larger than 2 MB with 413', () => {
    const oversized = Buffer.alloc(MAX_DOCTOR_PHOTO_BYTES + 1, 0xff);
    oversized[0] = 0xff;
    oversized[1] = 0xd8;
    oversized[2] = 0xff;
    expectPhotoError(
      () => validateDoctorPhoto({ buffer: oversized, size: oversized.length, mimetype: 'image/jpeg' }),
      413,
      'FILE_TOO_LARGE',
    );
  });

  test('only server-generated upload paths are considered managed files', () => {
    expect(isManagedDoctorPhotoPath('/uploads/doctors/doctor-4d8f4a2e-6c6c-4d3e-9d30-9f1f3f7a2b1c.png')).toBe(true);
    expect(isManagedDoctorPhotoPath('/uploads/doctors/doctor-4d8f4a2e-6c6c-4d3e-9d30-9f1f3f7a2b1c.webp')).toBe(true);
    expect(isManagedDoctorPhotoPath('/uploads/doctors/demo-DOC-1001.png')).toBe(false);
    expect(isManagedDoctorPhotoPath('/uploads/doctors/../../.env')).toBe(false);
    expect(isManagedDoctorPhotoPath('https://example.com/doctor-4d8f4a2e-6c6c-4d3e-9d30-9f1f3f7a2b1c.png')).toBe(false);
    expect(isManagedDoctorPhotoPath(null)).toBe(false);
    expect(isManagedDoctorPhotoPath('')).toBe(false);
  });
});

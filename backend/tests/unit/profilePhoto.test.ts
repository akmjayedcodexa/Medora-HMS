import path from 'path';
import { AppError } from '../../src/utils/AppError';
import { DOCTOR_PHOTO_DIR, PATIENT_PHOTO_DIR, USER_PHOTO_DIR } from '../../src/config/uploads';
import {
  MAX_PROFILE_PHOTO_BYTES,
  deleteManagedProfilePhoto,
  detectProfilePhotoType,
  isManagedProfilePhotoPath,
  isServableProfilePhotoPath,
  resolveProfilePhotoFile,
  saveProfilePhoto,
  validateProfilePhoto,
} from '../../src/utils/profilePhoto';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32, 0x11)]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x20, 0, 0, 0]), Buffer.from('WEBPVP8 '), Buffer.alloc(24, 0x22)]);

describe('Universal profile photo utilities', () => {
  test('detects real image signatures and rejects unsupported payloads', () => {
    expect(detectProfilePhotoType(PNG)).toBe('png');
    expect(detectProfilePhotoType(JPEG)).toBe('jpeg');
    expect(detectProfilePhotoType(WEBP)).toBe('webp');
    expect(detectProfilePhotoType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(detectProfilePhotoType(Buffer.alloc(0))).toBeNull();
  });

  test('enforces type, MIME agreement and 5 MB size limit', () => {
    expect(validateProfilePhoto({ buffer: PNG, size: PNG.length, mimetype: 'image/png' })).toBe('png');
    const expectError = (fn: () => unknown, status: number, code: string) => {
      try {
        fn();
        throw new Error('Expected validation error');
      } catch (error) {
        expect(error).toBeInstanceOf(AppError);
        expect((error as AppError).statusCode).toBe(status);
        expect((error as AppError).code).toBe(code);
      }
    };
    expectError(() => validateProfilePhoto({ buffer: PNG, size: PNG.length, mimetype: 'image/jpeg' }), 422, 'INVALID_PHOTO_TYPE');
    expectError(() => validateProfilePhoto({ buffer: Buffer.from('not-an-image'), size: 12, mimetype: 'image/png' }), 422, 'INVALID_PHOTO_TYPE');
    const oversized = Buffer.alloc(MAX_PROFILE_PHOTO_BYTES + 1, 1);
    oversized[0] = 0xff;
    oversized[1] = 0xd8;
    oversized[2] = 0xff;
    expectError(() => validateProfilePhoto({ buffer: oversized, size: oversized.length, mimetype: 'image/jpeg' }), 413, 'FILE_TOO_LARGE');
    expect(MAX_PROFILE_PHOTO_BYTES).toBe(5 * 1024 * 1024);
  });

  test('saves unique server-named files per profile kind and removes only managed uploads', async () => {
    const patientPath = await saveProfilePhoto('patient', { buffer: PNG, size: PNG.length, mimetype: 'image/png' });
    const userPath = await saveProfilePhoto('user', { buffer: JPEG, size: JPEG.length, mimetype: 'image/jpeg' });
    const doctorPath = await saveProfilePhoto('doctor', { buffer: WEBP, size: WEBP.length, mimetype: 'image/webp' });
    expect(patientPath).toMatch(/^\/uploads\/patients\/patient-[0-9a-f-]{36}\.png$/);
    expect(userPath).toMatch(/^\/uploads\/users\/user-[0-9a-f-]{36}\.jpg$/);
    expect(doctorPath).toMatch(/^\/uploads\/doctors\/doctor-[0-9a-f-]{36}\.webp$/);

    const patientFile = resolveProfilePhotoFile('patient', patientPath);
    expect(patientFile).not.toBeNull();
    expect(patientFile?.mimeType).toBe('image/png');
    expect(path.dirname(patientFile?.absolutePath ?? '')).toBe(path.resolve(PATIENT_PHOTO_DIR));
    expect(resolveProfilePhotoFile('user', userPath)?.mimeType).toBe('image/jpeg');
    expect(resolveProfilePhotoFile('doctor', doctorPath)?.mimeType).toBe('image/webp');

    // Cross-kind and traversal attempts are rejected, and seeded demo assets remain readable for doctors only.
    expect(isManagedProfilePhotoPath('patient', userPath)).toBe(false);
    expect(resolveProfilePhotoFile('patient', '/uploads/patients/../../.env')).toBeNull();
    expect(resolveProfilePhotoFile('patient', 'https://example.com/patient.png')).toBeNull();
    expect(isServableProfilePhotoPath('doctor', '/uploads/doctors/demo-DOC-1001.png')).toBe(true);
    expect(isServableProfilePhotoPath('patient', '/uploads/doctors/demo-DOC-1001.png')).toBe(false);
    expect(resolveProfilePhotoFile('doctor', '/uploads/doctors/demo-DOC-1001.png')?.absolutePath).toBe(path.resolve(DOCTOR_PHOTO_DIR, 'demo-DOC-1001.png'));

    await deleteManagedProfilePhoto('patient', patientPath);
    expect(resolveProfilePhotoFile('patient', patientPath) && require('fs').existsSync(patientFile?.absolutePath as string)).toBe(false);
    await deleteManagedProfilePhoto('user', userPath);
    await deleteManagedProfilePhoto('doctor', doctorPath);
    // Seeded demo assets are never considered managed/deletable.
    expect(isManagedProfilePhotoPath('doctor', '/uploads/doctors/demo-DOC-1001.png')).toBe(false);
    await expect(deleteManagedProfilePhoto('doctor', '/uploads/doctors/demo-DOC-1001.png')).resolves.toBeUndefined();
  });
});

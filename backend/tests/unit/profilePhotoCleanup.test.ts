import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { PATIENT_PHOTO_DIR, ensureUploadDirs } from '../../src/config/uploads';
import {
  cleanupObsoleteProfilePhoto,
  deleteManagedProfilePhotoIfUnreferenced,
} from '../../src/utils/profilePhotoCleanup';

function managedPatientPath(): { photoPath: string; absolutePath: string } {
  const photoPath = `/uploads/patients/patient-${crypto.randomUUID()}.jpg`;
  return { photoPath, absolutePath: path.join(PATIENT_PHOTO_DIR, path.basename(photoPath)) };
}

describe('Post-commit profile photo cleanup safety', () => {
  beforeAll(() => ensureUploadDirs());
  afterEach(() => jest.restoreAllMocks());

  test('preserves the old file when reference status cannot be verified', async () => {
    const { photoPath, absolutePath } = managedPatientPath();
    fs.writeFileSync(absolutePath, Buffer.from('old-photo'));
    const failingDb = { query: jest.fn().mockRejectedValue(new Error('database unavailable')) } as any;
    await expect(deleteManagedProfilePhotoIfUnreferenced('patient', photoPath, failingDb)).rejects.toThrow('database unavailable');
    expect(fs.existsSync(absolutePath)).toBe(true);
    fs.rmSync(absolutePath, { force: true });
  });

  test('keeps referenced files and deletes only unreferenced managed files', async () => {
    const { photoPath, absolutePath } = managedPatientPath();
    fs.writeFileSync(absolutePath, Buffer.from('shared-photo'));
    const referencedDb = { query: jest.fn().mockResolvedValue([[{ 1: 1 }], []]) } as any;
    await deleteManagedProfilePhotoIfUnreferenced('patient', photoPath, referencedDb);
    expect(fs.existsSync(absolutePath)).toBe(true);

    const unreferencedDb = { query: jest.fn().mockResolvedValue([[], []]) } as any;
    await deleteManagedProfilePhotoIfUnreferenced('patient', photoPath, unreferencedDb);
    expect(fs.existsSync(absolutePath)).toBe(false);
  });

  test('post-commit cleanup logs and preserves the file instead of throwing', async () => {
    const { photoPath, absolutePath } = managedPatientPath();
    fs.writeFileSync(absolutePath, Buffer.from('old-photo'));
    const failingDb = { query: jest.fn().mockRejectedValue(new Error('connection lost')) } as any;
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    await expect(cleanupObsoleteProfilePhoto('patient', photoPath, 'unit test', failingDb)).resolves.toBeUndefined();
    expect(fs.existsSync(absolutePath)).toBe(true);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Post-commit cleanup skipped'));
    fs.rmSync(absolutePath, { force: true });
  });
});

import fs from 'fs';
import path from 'path';
import { demoSeedGuard } from '../../src/scripts/seedDemoDoctorAccount';

describe('Demo account migration separation', () => {
  test('migration 005 is a harmless no-op and never creates demo accounts', () => {
    const migrationPath = path.resolve(__dirname, '../../../database/migrations/005_seed_demo_doctor_account.sql');
    const sql = fs.readFileSync(migrationPath, 'utf8');
    const executable = sql
      .split('\n')
      .map((line) => line.replace(/--.*$/, '').trim())
      .filter(Boolean)
      .join(' ')
      .trim();
    expect(executable).toBe('DO 0;');
    expect(executable).not.toMatch(/\b(INSERT|UPDATE|DELETE|REPLACE|CREATE|ALTER)\b/i);
  });

  test('explicit demo Doctor setup refuses production without intentional opt-in', () => {
    expect(demoSeedGuard('development', undefined).allowed).toBe(true);
    expect(demoSeedGuard('test', undefined).allowed).toBe(true);
    const blocked = demoSeedGuard('production', undefined);
    expect(blocked.allowed).toBe(false);
    expect(blocked.message).toMatch(/ALLOW_DEMO_SEED=true/);
    expect(demoSeedGuard('production', 'false').allowed).toBe(false);
    expect(demoSeedGuard('production', 'true').allowed).toBe(true);
  });
});

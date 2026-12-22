import { resolveInitOptions } from '../../src/scripts/dbInit';

describe('database initialization safety guards', () => {
  test('default initialization is non-destructive and does not request a reset', () => {
    const decision = resolveInitOptions(['--seed'], 'development', undefined, 'medora_hms');
    expect(decision.ok).toBe(true);
    if (decision.ok) {
      expect(decision.options).toEqual({ withSeed: true, reset: false, force: false });
    }
  });

  test('--reset without --force is refused with an explanatory message', () => {
    const decision = resolveInitOptions(['--reset', '--seed'], 'development', undefined, 'medora_hms');
    expect(decision.ok).toBe(false);
    if (!decision.ok) {
      expect(decision.message).toMatch(/Refusing to reset database `medora_hms`/);
      expect(decision.message).toMatch(/--force/);
    }
  });

  test('--reset --force is allowed outside production', () => {
    const decision = resolveInitOptions(['--reset', '--seed', '--force'], 'development', undefined, 'medora_hms');
    expect(decision.ok).toBe(true);
    if (decision.ok) {
      expect(decision.options).toEqual({ withSeed: true, reset: true, force: true });
    }
  });

  test('--reset --force is refused in production unless ALLOW_DB_RESET=true', () => {
    const blocked = resolveInitOptions(['--reset', '--force'], 'production', undefined, 'medora_hms');
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.message).toMatch(/NODE_ENV=production/);

    const allowed = resolveInitOptions(['--reset', '--force'], 'production', 'true', 'medora_hms', 'true');
    expect(allowed.ok).toBe(true);
  });

  test('production refuses to seed demo accounts unless explicitly overridden', () => {
    const blocked = resolveInitOptions(['--seed'], 'production', undefined, 'medora_hms', undefined);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.message).toMatch(/demonstration data/);

    const allowed = resolveInitOptions(['--seed'], 'production', undefined, 'medora_hms', 'true');
    expect(allowed.ok).toBe(true);
  });
});

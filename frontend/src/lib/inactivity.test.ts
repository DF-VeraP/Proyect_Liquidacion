import test from 'node:test';
import assert from 'node:assert/strict';
import { INACTIVITY_LIMIT_MS, isSessionExpired } from './inactivity';

test('isSessionExpired cierra sesión exactamente a los 30 minutos de inactividad', () => {
  const base = 1_700_000_000_000;
  assert.equal(INACTIVITY_LIMIT_MS, 30 * 60 * 1000);
  assert.equal(isSessionExpired(base, base + 29 * 60 * 1000 + 59_000), false);
  assert.equal(isSessionExpired(base, base + 30 * 60 * 1000), true);
  assert.equal(isSessionExpired(base, base + 45 * 60 * 1000), true);
});

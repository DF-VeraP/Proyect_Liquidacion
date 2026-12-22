export const INACTIVITY_LIMIT_MS = 30 * 60 * 1000; // 30 minutos
export const LAST_ACTIVITY_KEY = 'liq_last_activity';

export function isSessionExpired(
  lastActivityMs: number | null,
  nowMs: number = Date.now(),
  limitMs: number = INACTIVITY_LIMIT_MS
): boolean {
  if (!lastActivityMs || !Number.isFinite(lastActivityMs)) return false;
  return nowMs - lastActivityMs >= limitMs;
}

export function getLastActivity(): number | null {
  const raw = localStorage.getItem(LAST_ACTIVITY_KEY);
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

export function touchLastActivity(nowMs: number = Date.now()): void {
  localStorage.setItem(LAST_ACTIVITY_KEY, String(nowMs));
}

export function clearLastActivity(): void {
  localStorage.removeItem(LAST_ACTIVITY_KEY);
}

const UNIT_TO_MS: Record<string, number> = {
  ms: 1,
  s: 1_000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
};

export const DEFAULT_SESSION_TTL_MS = 3_600_000;

/**
 * Convierte una vigencia tipo `1h`, `30m`, `3600s` o `3600` (segundos) a
 * milisegundos. Se usa para calcular la expiración de `user_sessions` a
 * partir de `JWT_EXPIRES_IN`.
 */
export function parseDurationToMs(
  value: string | number | undefined,
  fallbackMs: number = DEFAULT_SESSION_TTL_MS,
): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? value * 1_000 : fallbackMs;
  }

  const normalized = (value ?? '').trim();
  if (normalized === '') {
    return fallbackMs;
  }

  const match = /^(\d+)\s*(ms|s|m|h|d)$/i.exec(normalized);
  if (match) {
    const amount = Number(match[1]);
    const unit = match[2].toLowerCase();
    const factor = UNIT_TO_MS[unit];
    return amount > 0 && factor ? amount * factor : fallbackMs;
  }

  const seconds = Number(normalized);
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1_000 : fallbackMs;
}

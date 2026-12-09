import { DEFAULT_SESSION_TTL_MS, parseDurationToMs } from './duration.util';

describe('duration.util', () => {
  it('convierte unidades de tiempo a milisegundos', () => {
    expect(parseDurationToMs('500ms')).toBe(500);
    expect(parseDurationToMs('30s')).toBe(30_000);
    expect(parseDurationToMs('15m')).toBe(15 * 60_000);
    expect(parseDurationToMs('2h')).toBe(2 * 3_600_000);
    expect(parseDurationToMs('1d')).toBe(86_400_000);
  });

  it('acepta segundos numéricos y cadenas sin unidad', () => {
    expect(parseDurationToMs('3600')).toBe(3_600_000);
    expect(parseDurationToMs(3600)).toBe(3_600_000);
  });

  it('usa el valor por defecto ante entradas inválidas', () => {
    expect(parseDurationToMs(undefined)).toBe(DEFAULT_SESSION_TTL_MS);
    expect(parseDurationToMs('')).toBe(DEFAULT_SESSION_TTL_MS);
    expect(parseDurationToMs('mañana')).toBe(DEFAULT_SESSION_TTL_MS);
    expect(parseDurationToMs('0h')).toBe(DEFAULT_SESSION_TTL_MS);
    expect(parseDurationToMs(-5)).toBe(DEFAULT_SESSION_TTL_MS);
  });
});

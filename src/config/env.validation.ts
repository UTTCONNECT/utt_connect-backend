const REQUIRED_VARIABLES = [
  'DB_HOST',
  'DB_PORT',
  'DB_USER',
  'DB_PASSWORD',
  'DB_NAME',
  'JWT_SECRET',
] as const;

function isBlank(value: unknown): boolean {
  return typeof value !== 'string' || value.trim() === '';
}

/**
 * Validación de entorno al arranque. Falla rápido si falta configuración
 * crítica en lugar de iniciar el API con valores vacíos.
 */
export function validateEnvironment(
  config: Record<string, unknown>,
): Record<string, unknown> {
  const missing = REQUIRED_VARIABLES.filter((variable) =>
    isBlank(config[variable]),
  );

  if (missing.length > 0) {
    throw new Error(
      `Faltan variables de entorno obligatorias: ${missing.join(', ')}. ` +
        'Copia .env.example a .env y completa los valores.',
    );
  }

  const dbPort = Number(config.DB_PORT);
  if (!Number.isInteger(dbPort) || dbPort <= 0 || dbPort > 65535) {
    throw new Error('DB_PORT debe ser un puerto válido (1-65535).');
  }

  const ttl = Number(config.MAGIC_LINK_TTL_MINUTES ?? 15);
  if (!Number.isFinite(ttl) || ttl < 10 || ttl > 15) {
    throw new Error(
      'MAGIC_LINK_TTL_MINUTES debe estar entre 10 y 15 minutos (ADR-001).',
    );
  }

  const jwtSecret = config.JWT_SECRET;
  if (typeof jwtSecret !== 'string' || jwtSecret.length < 32) {
    throw new Error('JWT_SECRET debe tener al menos 32 caracteres.');
  }

  const maxActiveSessions = Number(config.MAX_ACTIVE_SESSIONS ?? 2);
  if (
    !Number.isInteger(maxActiveSessions) ||
    maxActiveSessions < 1 ||
    maxActiveSessions > 10
  ) {
    throw new Error(
      'MAX_ACTIVE_SESSIONS debe ser un entero entre 1 y 10 (ADR-001 fija 2).',
    );
  }

  return config;
}

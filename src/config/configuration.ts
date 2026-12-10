export const configuration = () => ({
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 3000),

  database: {
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 5432),
    username: process.env.DB_USER ?? 'postgres',
    password: process.env.DB_PASSWORD ?? '',
    name: process.env.DB_NAME ?? 'utt_connect',
    ssl: process.env.DB_SSL === 'true',
  },

  jwt: {
    secret: process.env.JWT_SECRET ?? '',
    expiresIn: process.env.JWT_EXPIRES_IN ?? '1h',
  },

  firebase: {
    projectId: process.env.FIREBASE_PROJECT_ID ?? '',
    authEmulatorHost: process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '',
    webApiKey: process.env.FIREBASE_WEB_API_KEY ?? '',
    serviceAccountJson: process.env.FIREBASE_SERVICE_ACCOUNT_JSON ?? '',
  },

  app: {
    frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:4200',
    magicLinkTtlMinutes: Number(process.env.MAGIC_LINK_TTL_MINUTES ?? 15),
  },

  auth: {
    // ADR-001: máximo de sesiones concurrentes por usuario.
    maxActiveSessions: Number(process.env.MAX_ACTIVE_SESSIONS ?? 2),
  },
});

export default configuration;

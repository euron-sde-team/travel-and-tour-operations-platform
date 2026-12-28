import 'dotenv/config';

export interface Config {
  nodeEnv: string;
  port: number;
  webOrigin: string;
  databaseUrl: string;
  jwtSecret: string;
  autoMigrate: boolean;
  cookieSecure: boolean;
}

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function loadConfig(): Config {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const jwtSecret = required('JWT_SECRET', nodeEnv === 'production' ? undefined : 'dev-only-change-me');
  if (nodeEnv === 'production' && jwtSecret === 'dev-only-change-me') {
    throw new Error('JWT_SECRET must be changed from the development default in production');
  }
  return {
    nodeEnv,
    port: Number(process.env.PORT ?? 4000),
    webOrigin: process.env.WEB_ORIGIN ?? 'http://localhost:5173',
    databaseUrl: required('DATABASE_URL', 'postgres://travel:travel-dev-only@localhost:5432/travel_tour'),
    jwtSecret,
    autoMigrate: (process.env.AUTO_MIGRATE ?? 'true').toLowerCase() !== 'false',
    cookieSecure: nodeEnv === 'production',
  };
}

export const config = loadConfig();

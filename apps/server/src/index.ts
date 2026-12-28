import { createApp } from './app';
import { config } from './config';
import { pool } from './db/pool';
import { runMigrations } from './db/migrate';

async function main(): Promise<void> {
  if (config.autoMigrate) {
    const applied = await runMigrations();
    if (applied.length) console.log(`Migrations applied: ${applied.join(', ')}`);
  }
  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log(`API listening on http://localhost:${config.port}`);
  });
  const shutdown = () => {
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start:', err);
  process.exit(1);
});

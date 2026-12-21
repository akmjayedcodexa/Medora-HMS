import { createApp } from './app';
import { env } from './config/env';
import { closePool, pool } from './config/db';

async function start(): Promise<void> {
  try {
    // Fail fast if MySQL is unreachable so misconfiguration is obvious.
    await pool.query('SELECT 1');
    const app = createApp();
    const server = app.listen(env.port, () => {
      // eslint-disable-next-line no-console
      console.log(`Medora HMS API listening on http://localhost:${env.port}`);
      // eslint-disable-next-line no-console
      console.log(`Swagger documentation: http://localhost:${env.port}/api/docs`);
    });

    const shutdown = (signal: string) => {
      // eslint-disable-next-line no-console
      console.log(`\n${signal} received — shutting down Medora HMS API`);
      server.close(() => {
        closePool()
          .then(() => process.exit(0))
          .catch(() => process.exit(1));
      });
    };
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Failed to start Medora HMS API. Check that MySQL is running and backend/.env is correct.', error);
    process.exit(1);
  }
}

void start();

import { createApp } from './app';
import { env } from './config/env';
import { logger } from './utils/logger';
import { closePool, pool } from './config/db';

async function start(): Promise<void> {
  try {
    // Fail fast if MySQL is unreachable so misconfiguration is obvious.
    await pool.query('SELECT 1');
    const app = createApp();
    const server = app.listen(env.port, env.apiHost, () => {
      logger.info('server.started', { host: env.apiHost, port: env.port, environment: env.nodeEnv });
      if (env.apiDocsEnabled) {
        logger.info('server.api_docs_enabled', { path: '/api/docs' });
      }
    });
    server.keepAliveTimeout = 65_000;
    server.headersTimeout = 66_000;

    let shuttingDown = false;
    const shutdown = (signal: string) => {
      if (shuttingDown) return;
      shuttingDown = true;
      logger.info('server.shutdown', { signal });
      const forceTimer = setTimeout(() => {
        server.closeAllConnections?.();
        process.exit(1);
      }, 10_000);
      forceTimer.unref();
      server.close(() => {
        closePool()
          .then(() => process.exit(0))
          .catch(() => process.exit(1));
      });
    };
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch (error) {
    logger.error('server.start_failed', {
      reason: 'Check database connectivity and environment configuration.',
      error: error instanceof Error ? error : new Error('Unknown startup error'),
    });
    process.exit(1);
  }
}

void start();

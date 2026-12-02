import { env } from './env';
import { logger } from './logger';
import * as land from './services/tn-land-records.service';
import { createLandWorkerApp, MIN_SECRET_LENGTH } from './services/land-worker-app';

// Land Records worker entry: `node dist/land-worker.js` (compose service
// land-worker). Internal network only - no host port. Fails closed without
// its secret.

if (env.LAND_WORKER_SECRET.length < MIN_SECRET_LENGTH) {
  logger.fatal(`LAND_WORKER_SECRET missing or shorter than ${MIN_SECRET_LENGTH} characters - land worker not started`);
  process.exit(1);
}

const server = createLandWorkerApp(land, env.LAND_WORKER_SECRET).listen(env.LAND_WORKER_PORT, () => {
  logger.info({ port: env.LAND_WORKER_PORT, maxSessions: env.LAND_MAX_SESSIONS }, 'land worker listening');
});

// Pay the slow first browser start now, not on an advocate's first search.
void land.warmLandBrowser().catch((err) => logger.warn({ err }, 'land worker warm-up failed'));

const shutdown = (signal: string) => {
  logger.info({ signal }, 'land worker shutting down');
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5_000).unref();
};
// A stray Playwright rejection must not drop every open search.
process.on('unhandledRejection', (err) => logger.error({ err }, 'land worker: unhandled rejection'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

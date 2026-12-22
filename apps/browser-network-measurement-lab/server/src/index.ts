import { createApp } from './app.ts';
import { serverConfig } from './config.ts';

const app = createApp();

const server = app.listen(serverConfig.port, serverConfig.host, () => {
  console.log(
    `[BNML Speed Server] listening on http://localhost:${serverConfig.port} (region: ${serverConfig.region})`,
  );
  console.log(
    `[BNML Speed Server] endpoints: GET /api/health, GET /api/speed/download, POST /api/speed/upload, GET /api/speed/ping`,
  );
});

const shutdown = (signal: string) => {
  console.log(`[BNML Speed Server] received ${signal}, shutting down...`);
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

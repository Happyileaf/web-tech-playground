import cors from 'cors';
import express, { type Express } from 'express';
import { errorHandler, notFoundHandler } from './middleware/error-handler.ts';
import { createSpeedRouter } from './routes/speed-routes.ts';

export const createApp = (): Express => {
  const app = express();

  app.disable('x-powered-by');
  app.use(
    cors({
      origin: true,
      methods: ['GET', 'POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Cache-Control', 'Pragma', 'X-Requested-With'],
      exposedHeaders: ['Content-Length', 'Server-Timing', 'Timing-Allow-Origin'],
      maxAge: 600,
    }),
  );
  app.use(express.json({ limit: '1mb' }));

  app.use((req, res, next) => {
    res.setHeader('Timing-Allow-Origin', '*');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Server-Timing, Timing-Allow-Origin');
    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    }
    next();
  });

  app.use('/api', createSpeedRouter());

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};

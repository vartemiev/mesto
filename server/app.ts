import express from 'express';
import type { Services } from './container.ts';
import { errorHandler } from './middleware/error-handler.ts';
import { createApiRouter } from './routes/api.ts';

export function createApp(services: Services) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));
  app.use('/api', createApiRouter(services));
  app.use(errorHandler);
  return app;
}

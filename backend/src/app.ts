import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { authRouter } from './routes/auth.routes';
import { comparisonRouter } from './routes/comparison.routes';
import { dashboardRouter } from './routes/dashboard.routes';
import { documentRouter } from './routes/document.routes';
import { notificationRouter } from './routes/notification.routes';
import { projectRouter } from './routes/project.routes';
import { changeRouter, reviewRouter } from './routes/review.routes';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  // Behind a hosting platform's proxy (Railway, Render) the client IP arrives in
  // X-Forwarded-For. Trust exactly one hop so the login rate limit counts real
  // clients instead of the proxy, and so a client cannot spoof its own IP.
  if (env.isProd) app.set('trust proxy', 1);
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, cb) => {
        // No Origin header = same-origin or non-browser client (curl, tests).
        if (!origin || env.corsOrigins.includes(origin)) return cb(null, true);
        cb(null, false);
      },
      credentials: true, // required for the refresh-token cookie
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => res.json({ data: { status: 'ok' } }));
  app.use('/api/auth', authRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/projects', projectRouter);
  app.use('/api/documents', documentRouter);
  app.use('/api/comparisons', comparisonRouter);
  app.use('/api/reviews', reviewRouter);
  app.use('/api/changes', changeRouter);
  app.use('/api/notifications', notificationRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

import express, { type Express } from 'express';
import cors from 'cors';
import { createApiRouter } from './routes/api.ts';

export function createExpressApp(): Express {
  const app = express();
  app.set('trust proxy', 1);

  // Explicit origin allowlist for CORS (never wildcard '*' on authenticated endpoints)
  const rawAllowed = (process.env.ALLOWED_ORIGINS || 'http://localhost:3000,http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  if (process.env.APP_URL) {
    rawAllowed.push(process.env.APP_URL.trim());
  }
  if (process.env.VERCEL_URL) {
    rawAllowed.push(`https://${process.env.VERCEL_URL.trim()}`);
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    rawAllowed.push(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`);
  }
  const allowedOrigins = new Set(rawAllowed);

  app.use(
    cors({
      origin(origin, callback) {
        // Same-origin or server-to-server requests without Origin header are allowed
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        // Allow AI Studio & Vercel preview/production origins
        if (origin.endsWith('.run.app') || origin.endsWith('.vercel.app')) {
          callback(null, true);
          return;
        }
        callback(new Error('Origin not allowed by CORS policy'));
      },
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Idempotency-Key'],
    }),
  );

  // Defensive HTTP security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '1mb' }));

  // Mount REST API before frontend static/Vite middleware
  app.use('/api', createApiRouter());

  return app;
}

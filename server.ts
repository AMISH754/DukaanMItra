import 'dotenv/config';
import express, { type Express } from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApiRouter } from './server/routes/api.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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
  const allowedOrigins = new Set(rawAllowed);

  app.use(
    cors({
      origin(origin, callback) {
        // Same-origin or server-to-server requests without Origin header are allowed
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        // Allow AI Studio preview origins (*.run.app) in dev preview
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

async function startServer(): Promise<void> {
  const app = createExpressApp();
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`DukaanMitra server listening on http://localhost:${port}`);
  });
}

// Only start HTTP server when executed directly (allows tests to import createExpressApp)
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

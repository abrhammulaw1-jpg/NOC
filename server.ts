import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { dbQueryOne, getDbEngine, initializeDatabase } from './backend/db/database.ts';
import { wsHub } from './backend/realtime/wsHub.ts';
import { authRouter } from './backend/routes/authRoutes.ts';
import { marketplaceRouter } from './backend/routes/marketplaceRoutes.ts';
import { paymentAdminRouter } from './backend/routes/paymentAndAdminRoutes.ts';
import { getPaymentGatewayConfig } from './backend/services/paymentsGateway.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

export function createNocApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    })
  );

  // Origin-aware CORS (never wildcard '*' on authenticated endpoints)
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    const appUrl = process.env.APP_URL?.trim();
    const allowedOrigins = new Set<string>([
      'http://localhost:3000',
      'http://127.0.0.1:3000',
    ]);
    if (appUrl) {
      allowedOrigins.add(appUrl.replace(/\/$/, ''));
    }

    const requestHostOrigin = req.headers.host
      ? `${req.protocol || 'https'}://${req.headers.host}`
      : '';
    if (requestHostOrigin) {
      allowedOrigins.add(requestHostOrigin);
    }

    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Unified Health Endpoint
  app.get('/api/v1/health', async (_req, res) => {
    try {
      const cargoCount = await dbQueryOne<{ count: number }>('SELECT COUNT(*) AS count FROM cargo_requests');
      const ordersCount = await dbQueryOne<{ count: number }>('SELECT COUNT(*) AS count FROM transport_orders');
      res.json({
        status: 'ok',
        service: 'noc-unified-api',
        dbEngine: getDbEngine(),
        currency: 'ETB',
        languages: ['en', 'am'],
        gateways: getPaymentGatewayConfig(),
        cargoCount: cargoCount?.count ?? 0,
        ordersCount: ordersCount?.count ?? 0,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      console.error('Health check failed:', err);
      res.status(503).json({ status: 'error', error: 'Database unavailable' });
    }
  });

  // Shared REST API Routes (Android + Public Website + Admin Dashboard)
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1', marketplaceRouter);
  app.use('/api/v1', paymentAdminRouter);

  // API 404 handler
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  return app;
}

async function startServer() {
  await initializeDatabase();
  const app = createNocApp();
  const server = http.createServer(app);
  wsHub.attach(server);

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`NOC Unified Platform Server running on http://0.0.0.0:${PORT} [DB: ${getDbEngine()}]`);
  });
}

if (process.env.NOC_NO_AUTO_START !== '1') {
  startServer().catch((err) => {
    console.error('Failed to start NOC server:', err);
    process.exit(1);
  });
}

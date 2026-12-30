import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { buildIceConfig } from './server/iceConfig.js';
import { attachSignalingServer } from './server/signaling.js';

const PORT = Number.parseInt(process.env.PORT ?? '3000', 10);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const server = http.createServer(app);
  const signaling = attachSignalingServer(server, '/ws');

  // Health endpoint (aggregate stats only — no room codes or peer data exposed)
  app.get('/api/health', (_req, res) => {
    const metrics = signaling.getMetrics();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      status: 'ok',
      uptimeSec: Math.floor(process.uptime()),
      activeRooms: metrics.activeRooms,
      connectedPeers: metrics.connectedPeers,
      turnConfigured: buildIceConfig().turnConfigured,
    });
  });

  // ICE servers endpoint — mints ephemeral TURN credentials server-side when configured
  app.get('/api/ice-config', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(buildIceConfig());
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { maxAge: '1h', index: false }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path === '/ws') {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    const ice = buildIceConfig();
    console.log(
      `[ULTRASEND] Listening on http://0.0.0.0:${PORT} (${isProduction ? 'production' : 'development'}) · TURN: ${
        ice.turnConfigured ? ice.turnCredentialType : 'not configured (STUN only)'
      }`
    );
  });

  const shutdown = () => {
    signaling.close();
    server.close(() => process.exit(0));
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('[ULTRASEND] Failed to start server:', err);
  process.exit(1);
});

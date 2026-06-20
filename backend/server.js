// server.js — SpendWise Express API Server
require('dotenv').config();

const express = require('express');
const cors    = require('cors');
const helmet  = require('helmet');
const path    = require('path');
const { initSchema } = require('./db');

const app  = express();
const PORT = process.env.PORT || 5000;

// ── MIDDLEWARE ──────────────────────────────────────────────
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: '*', credentials: true }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ── SERVE FRONTEND STATIC FILES ─────────────────────────────
const frontendPath = path.join(__dirname, '..', 'frontend', 'public');
app.use(express.static(frontendPath));

// Request logger (dev only)
if (process.env.NODE_ENV !== 'production') {
  app.use((req, _res, next) => {
    console.log(`${new Date().toISOString().slice(11,19)}  ${req.method.padEnd(7)} ${req.path}`);
    next();
  });
}

// ── API ROUTES ──────────────────────────────────────────────
app.use('/api/auth',         require('./routes/auth'));
app.use('/api/transactions', require('./routes/transactions'));
app.use('/api/budgets',      require('./routes/budget'));

// ── HEALTH CHECK ────────────────────────────────────────────
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ── CATCH-ALL: serve login.html for any non-API route ───────
app.get('*', (_req, res) => {
  res.sendFile(path.join(frontendPath, 'login.html'));
});

// ── GLOBAL ERROR HANDLER ────────────────────────────────────
app.use((err, _req, res, _next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

// ── START ───────────────────────────────────────────────────
async function start() {
  try {
    await initSchema();
    app.listen(PORT, () => {
      console.log(`\n🚀  SpendWise running on http://localhost:${PORT}`);
      console.log(`🌐  Open in browser: http://localhost:${PORT}/login.html`);
      console.log(`📋  API Endpoints:`);
      console.log(`    POST   /api/auth/register`);
      console.log(`    POST   /api/auth/login`);
      console.log(`    GET    /api/auth/me`);
      console.log(`    GET    /api/transactions`);
      console.log(`    POST   /api/transactions`);
      console.log(`    DELETE /api/transactions/:id`);
      console.log(`    GET    /api/transactions/summary`);
      console.log(`    GET    /api/transactions/trend`);
      console.log(`    GET    /api/transactions/categories`);
      console.log(`    GET    /api/budgets/with-spending`);
      console.log(`    POST   /api/budgets`);
      console.log(`    DELETE /api/budgets/:id\n`);
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

start();
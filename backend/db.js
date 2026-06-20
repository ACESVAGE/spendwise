// db.js — PostgreSQL connection pool + schema initialisation
const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  host:     process.env.DB_HOST     || 'localhost',
  port:     parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME     || 'spendwise',
  user:     process.env.DB_USER     || 'postgres',
  password: process.env.DB_PASSWORD || '',
});

// Test connection on startup
pool.connect((err, client, release) => {
  if (err) {
    console.error('❌  Database connection failed:', err.message);
    console.error('    Check your .env file and make sure PostgreSQL is running.');
    process.exit(1);
  }
  release();
  console.log('✅  Connected to PostgreSQL');
});

// ── CREATE TABLES IF THEY DON'T EXIST ──
async function initSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id         SERIAL PRIMARY KEY,
      name       VARCHAR(100) NOT NULL,
      email      VARCHAR(150) UNIQUE NOT NULL,
      password   TEXT NOT NULL,
      currency   VARCHAR(10)  DEFAULT 'KES',
      created_at TIMESTAMPTZ  DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id          SERIAL PRIMARY KEY,
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type        VARCHAR(10) NOT NULL CHECK (type IN ('income','expense')),
      amount      NUMERIC(14,2) NOT NULL CHECK (amount > 0),
      description TEXT NOT NULL,
      category    VARCHAR(60)  NOT NULL,
      tx_date     DATE NOT NULL,
      account     VARCHAR(60)  DEFAULT 'M-Pesa',
      notes       TEXT,
      created_at  TIMESTAMPTZ  DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS budgets (
      id         SERIAL PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category   VARCHAR(60) NOT NULL,
      cap        NUMERIC(14,2) NOT NULL CHECK (cap > 0),
      month      CHAR(7) NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE (user_id, category, month)
    );

    CREATE INDEX IF NOT EXISTS idx_tx_user_date ON transactions(user_id, tx_date);
    CREATE INDEX IF NOT EXISTS idx_budgets_user ON budgets(user_id, month);
  `);
  console.log('✅  Database schema ready');
}

module.exports = { pool, initSchema };
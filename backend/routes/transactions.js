// routes/transactions.js — Full CRUD for transactions
const express  = require('express');
const { pool } = require('../db');
const auth     = require('../middleware/auth');

const router = express.Router();
// All routes require authentication
router.use(auth);

// ── GET ALL (with optional filters) ───────────────────────
// GET /api/transactions?month=2026-06&type=expense&category=Food
router.get('/', async (req, res) => {
  try {
    const { month, type, category, limit = 200 } = req.query;
    const params  = [req.user.id];
    const clauses = ['user_id = $1'];
    let   idx     = 2;

    if (month) {
      clauses.push(`TO_CHAR(tx_date, 'YYYY-MM') = $${idx++}`);
      params.push(month);
    }
    if (type && ['income','expense'].includes(type)) {
      clauses.push(`type = $${idx++}`);
      params.push(type);
    }
    if (category) {
      clauses.push(`category = $${idx++}`);
      params.push(category);
    }

    const sql = `
      SELECT id, type, amount, description, category, tx_date, account, notes, created_at
      FROM transactions
      WHERE ${clauses.join(' AND ')}
      ORDER BY tx_date DESC, created_at DESC
      LIMIT $${idx}
    `;
    params.push(parseInt(limit));

    const result = await pool.query(sql, params);
    res.json(result.rows);
  } catch (err) {
    console.error('GET transactions:', err);
    res.status(500).json({ error: 'Failed to fetch transactions' });
  }
});

// ── GET SUMMARY (dashboard stats) ─────────────────────────
// GET /api/transactions/summary?month=2026-06
router.get('/summary', async (req, res) => {
  try {
    const { month } = req.query;
    const currentMonth = month || new Date().toISOString().slice(0, 7);

    const result = await pool.query(`
      SELECT
        COALESCE(SUM(CASE WHEN type='income'  THEN amount ELSE 0 END), 0) AS total_income,
        COALESCE(SUM(CASE WHEN type='expense' THEN amount ELSE 0 END), 0) AS total_expenses,
        COALESCE(SUM(CASE WHEN type='income'  AND TO_CHAR(tx_date,'YYYY-MM')=$2 THEN amount ELSE 0 END), 0) AS month_income,
        COALESCE(SUM(CASE WHEN type='expense' AND TO_CHAR(tx_date,'YYYY-MM')=$2 THEN amount ELSE 0 END), 0) AS month_expenses,
        COUNT(*) AS total_count
      FROM transactions
      WHERE user_id = $1
    `, [req.user.id, currentMonth]);

    res.json(result.rows[0]);
  } catch (err) {
    console.error('Summary error:', err);
    res.status(500).json({ error: 'Failed to fetch summary' });
  }
});

// ── GET CATEGORY BREAKDOWN ────────────────────────────────
// GET /api/transactions/categories?month=2026-06
router.get('/categories', async (req, res) => {
  try {
    const { month } = req.query;
    const params  = [req.user.id];
    const clauses = ["user_id = $1 AND type = 'expense'"];

    if (month) {
      clauses.push(`TO_CHAR(tx_date, 'YYYY-MM') = $2`);
      params.push(month);
    }

    const result = await pool.query(`
      SELECT category, SUM(amount) AS total, COUNT(*) AS count
      FROM transactions
      WHERE ${clauses.join(' AND ')}
      GROUP BY category
      ORDER BY total DESC
    `, params);

    res.json(result.rows);
  } catch (err) {
    console.error('Categories error:', err);
    res.status(500).json({ error: 'Failed to fetch categories' });
  }
});

// ── GET MONTHLY TREND (last 6 months) ─────────────────────
// GET /api/transactions/trend
router.get('/trend', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        TO_CHAR(tx_date, 'YYYY-MM') AS month,
        COALESCE(SUM(CASE WHEN type='income'  THEN amount ELSE 0 END), 0) AS income,
        COALESCE(SUM(CASE WHEN type='expense' THEN amount ELSE 0 END), 0) AS expenses
      FROM transactions
      WHERE user_id = $1
        AND tx_date >= DATE_TRUNC('month', NOW()) - INTERVAL '5 months'
      GROUP BY month
      ORDER BY month ASC
    `, [req.user.id]);

    res.json(result.rows);
  } catch (err) {
    console.error('Trend error:', err);
    res.status(500).json({ error: 'Failed to fetch trend' });
  }
});

// ── CREATE ─────────────────────────────────────────────────
// POST /api/transactions
// Body: { type, amount, description, category, tx_date, account?, notes? }
router.post('/', async (req, res) => {
  try {
    const { type, amount, description, category, tx_date, account = 'M-Pesa', notes = '' } = req.body;

    if (!type || !amount || !description || !category || !tx_date) {
      return res.status(400).json({ error: 'type, amount, description, category, and tx_date are required' });
    }
    if (!['income','expense'].includes(type)) {
      return res.status(400).json({ error: 'type must be income or expense' });
    }
    if (isNaN(amount) || Number(amount) <= 0) {
      return res.status(400).json({ error: 'amount must be a positive number' });
    }

    const result = await pool.query(`
      INSERT INTO transactions (user_id, type, amount, description, category, tx_date, account, notes)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *
    `, [req.user.id, type, amount, description.trim(), category, tx_date, account, notes]);

    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('POST transaction:', err);
    res.status(500).json({ error: 'Failed to save transaction' });
  }
});

// ── UPDATE ─────────────────────────────────────────────────
// PUT /api/transactions/:id
router.put('/:id', async (req, res) => {
  try {
    const { type, amount, description, category, tx_date, account, notes } = req.body;
    const { id } = req.params;

    const result = await pool.query(`
      UPDATE transactions
      SET type=$1, amount=$2, description=$3, category=$4, tx_date=$5, account=$6, notes=$7
      WHERE id=$8 AND user_id=$9
      RETURNING *
    `, [type, amount, description, category, tx_date, account, notes, id, req.user.id]);

    if (!result.rows.length) return res.status(404).json({ error: 'Transaction not found' });
    res.json(result.rows[0]);
  } catch (err) {
    console.error('PUT transaction:', err);
    res.status(500).json({ error: 'Failed to update transaction' });
  }
});

// ── DELETE ─────────────────────────────────────────────────
// DELETE /api/transactions/:id
router.delete('/:id', async (req, res) => {
  try {
    const result = await pool.query(
      'DELETE FROM transactions WHERE id=$1 AND user_id=$2 RETURNING id',
      [req.params.id, req.user.id]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Transaction not found' });
    res.json({ message: 'Transaction deleted', id: result.rows[0].id });
  } catch (err) {
    console.error('DELETE transaction:', err);
    res.status(500).json({ error: 'Failed to delete transaction' });
  }
});

module.exports = router;
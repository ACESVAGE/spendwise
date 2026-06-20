// routes/budgets.js — Budget CRUD
const express  = require('express');
const { pool } = require('../db');
const auth     = require('../middleware/auth');

const router = express.Router();
router.use(auth);

// ── GET ALL BUDGETS ────────────────────────────────────────
// GET /api/budgets?month=2026-06
router.get('/', async (req, res) => {
  try {
    const { month } = req.query;
    const params  = [req.user.id];
    const clauses = ['user_id = $1'];

    if (month) {
      clauses.push('month = $2');
      params.push(month);
    }

    const result = await pool.query(
      `SELECT * FROM budgets WHERE ${clauses.join(' AND ')} ORDER BY month DESC, category ASC`,
      params
    );
    res.json(result.rows);
  } catch (err) {
    console.error('GET budgets:', err);
    res.status(500).json({ error: 'Failed to fetch budgets' });
  }
});

// ── GET BUDGETS WITH ACTUAL SPENDING ──────────────────────
// GET /api/budgets/with-spending?month=2026-06
router.get('/with-spending', async (req, res) => {
  try {
    const month = req.query.month || new Date().toISOString().slice(0, 7);

    const result = await pool.query(`
      SELECT
        b.id,
        b.category,
        b.cap,
        b.month,
        COALESCE(SUM(t.amount), 0) AS spent
      FROM budgets b
      LEFT JOIN transactions t
        ON t.user_id = b.user_id
        AND t.category = b.category
        AND t.type = 'expense'
        AND TO_CHAR(t.tx_date, 'YYYY-MM') = b.month
      WHERE b.user_id = $1 AND b.month = $2
      GROUP BY b.id, b.category, b.cap, b.month
      ORDER BY b.category ASC
    `, [req.user.id, month]);

    res.json(result.rows);
  } catch (err) {
    console.error('Budgets with spending error:', err);
    res.status(500).json({ error: 'Failed to fetch budget data' });
  }
});

// ── CREATE / UPSERT ────────────────────────────────────────
// POST /api/budgets
// Body: { category, cap, month }
router.post('/', async (req, res) => {
  try {
    const { category, cap, month } = req.body;

    if (!category || !cap || !month) {
      return res.status(400).json({ error: 'category, cap, and month are required' });
    }
    if (isNaN(cap) || Number(cap) <= 0) {
      return res.status(400).json({ error: 'cap must be a positive number' });
    }

    // Upsert — update if same category+month already exists
    const result = await pool.query(`
      INSERT INTO budgets (user_id, category, cap, month)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (user_id, category, month)
      DO UPDATE SET cap = EXCLUDED.cap
      RETURNING *
    `, [req.user.id, category, cap, month]);

    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('POST budget:', err);
    res.status(500).json({ error: 'Failed to save budget' });
  }
});

// ── DELETE ─────────────────────────────────────────────────
// DELETE /api/budgets/:id
router.delete('/:id', async (req, res) => {
  try {
    const result = await pool.query(
      'DELETE FROM budgets WHERE id=$1 AND user_id=$2 RETURNING id',
      [req.params.id, req.user.id]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Budget not found' });
    res.json({ message: 'Budget deleted', id: result.rows[0].id });
  } catch (err) {
    console.error('DELETE budget:', err);
    res.status(500).json({ error: 'Failed to delete budget' });
  }
});

module.exports = router;
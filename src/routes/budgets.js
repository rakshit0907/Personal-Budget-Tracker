const express = require("express");
const db = require("../db");

const router = express.Router();

router.get("/", (req, res) => {
  const rows = db
    .prepare(
      "SELECT id, category, monthly_limit FROM budgets WHERE user_id = ? ORDER BY category COLLATE NOCASE"
    )
    .all(req.user.id);
  res.json(rows);
});

// setting a budget for a category that already has one just updates it
router.post("/", (req, res) => {
  const body = req.body || {};
  const category = String(body.category ?? "").trim();
  const limit = Number(body.monthly_limit);

  const errors = [];
  if (!category || category.length > 50) {
    errors.push("category is required (max 50 characters)");
  }
  if (!Number.isFinite(limit) || limit <= 0 || limit > 1e12) {
    errors.push("monthly limit must be a positive number");
  }
  if (errors.length) return res.status(400).json({ errors });

  db.prepare(
    `INSERT INTO budgets (user_id, category, monthly_limit) VALUES (?, ?, ?)
     ON CONFLICT(user_id, category) DO UPDATE SET monthly_limit = excluded.monthly_limit`
  ).run(req.user.id, category, limit);

  res
    .status(201)
    .json(
      db
        .prepare("SELECT id, category, monthly_limit FROM budgets WHERE user_id = ? AND category = ?")
        .get(req.user.id, category)
    );
});

router.delete("/:id", (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ error: "id must be a positive whole number" });
  }

  const result = db.prepare("DELETE FROM budgets WHERE id = ? AND user_id = ?").run(id, req.user.id);
  if (result.changes === 0) {
    return res.status(404).json({ error: "Budget not found" });
  }
  res.status(204).end();
});

module.exports = router;
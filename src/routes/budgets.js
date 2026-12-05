const express = require("express");
const db = require("../db");

const router = express.Router();

router.get("/", (req, res) => {
  const rows = db
    .prepare("SELECT * FROM budgets ORDER BY category COLLATE NOCASE")
    .all();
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
    `INSERT INTO budgets (category, monthly_limit) VALUES (?, ?)
     ON CONFLICT(category) DO UPDATE SET monthly_limit = excluded.monthly_limit`
  ).run(category, limit);

  res
    .status(201)
    .json(db.prepare("SELECT * FROM budgets WHERE category = ?").get(category));
});

router.delete("/:id", (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ error: "id must be a positive whole number" });
  }

  const result = db.prepare("DELETE FROM budgets WHERE id = ?").run(id);
  if (result.changes === 0) {
    return res.status(404).json({ error: "Budget not found" });
  }
  res.status(204).end();
});

module.exports = router;
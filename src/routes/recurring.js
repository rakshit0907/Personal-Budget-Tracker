const express = require("express");
const db = require("../db");
const { generateDue, nthDate, isRealDate } = require("../recurring");

const router = express.Router();

const COLS = "id, type, amount, category, note, frequency, start_date, created_count";

function earliestStart() {
  const d = new Date();
  d.setFullYear(d.getFullYear() - 1);
  return d.toLocaleDateString("en-CA");
}

const withNext = (r) => ({ ...r, next_due: nthDate(r, r.created_count) });

router.get("/", (req, res) => {
  const rows = db
    .prepare(`SELECT ${COLS} FROM recurring WHERE user_id = ? ORDER BY category COLLATE NOCASE, id`)
    .all(req.user.id);
  res.json(rows.map(withNext));
});

router.post("/", (req, res) => {
  const body = req.body || {};
  const type = body.type;
  const amount = Number(body.amount);
  const category = String(body.category ?? "").trim();
  const note = String(body.note ?? "").trim();
  const frequency = body.frequency;
  const start = String(body.start_date ?? "");

  const errors = [];
  if (type !== "Income" && type !== "Expense") errors.push("type must be Income or Expense");
  if (!Number.isFinite(amount) || amount <= 0) errors.push("amount must be a positive number");
  if (!category || category.length > 50) errors.push("category is required (max 50 characters)");
  if (note.length > 200) errors.push("note is too long (max 200 characters)");
  if (frequency !== "Monthly" && frequency !== "Weekly") {
    errors.push("frequency must be Monthly or Weekly");
  }
  if (!isRealDate(start)) {
    errors.push("start date must be a real date like 2026-12-01");
  } else if (start < earliestStart()) {
    errors.push("start date can be at most one year in the past");
  }
  if (errors.length) return res.status(400).json({ errors });

  const result = db
    .prepare(
      "INSERT INTO recurring (user_id, type, amount, category, note, frequency, start_date) VALUES (?, ?, ?, ?, ?, ?, ?)"
    )
    .run(req.user.id, type, amount, category, note, frequency, start);

  generateDue(req.user.id); // a start date in the past creates its transactions right away

  const rule = db
    .prepare(`SELECT ${COLS} FROM recurring WHERE id = ? AND user_id = ?`)
    .get(Number(result.lastInsertRowid), req.user.id);
  res.status(201).json(withNext(rule));
});

router.post("/run", (req, res) => {
  res.json({ generated: generateDue(req.user.id) });
});

router.delete("/:id", (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ error: "id must be a positive whole number" });
  }
  const result = db.prepare("DELETE FROM recurring WHERE id = ? AND user_id = ?").run(id, req.user.id);
  if (result.changes === 0) return res.status(404).json({ error: "Rule not found" });
  res.status(204).end();
});

module.exports = router;
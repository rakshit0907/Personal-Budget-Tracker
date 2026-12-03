const express = require("express");
const db = require("../db");

const router = express.Router();

// checks the request body and returns cleaned values plus any errors
function check(body) {
  const type = body.type;
  const amount = Number(body.amount);
  const category = String(body.category ?? "").trim();
  const date = String(body.date ?? "");
  const note = String(body.note ?? "").trim();

  const errors = [];
  if (type !== "Income" && type !== "Expense") {
    errors.push("type must be Income or Expense");
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    errors.push("amount must be a positive number");
  }
  if (!category || category.length > 50) {
    errors.push("category is required (max 50 characters)");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) {
    errors.push("date must look like 2026-12-01");
  }
  if (note.length > 200) {
    errors.push("note is too long (max 200 characters)");
  }

  return { errors, data: { type, amount, category, date, note } };
}

function parseId(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    res.status(400).json({ error: "id must be a positive whole number" });
    return null;
  }
  return id;
}

router.get("/", (req, res) => {
  const rows = db
    .prepare("SELECT * FROM transactions ORDER BY date DESC, id DESC")
    .all();
  res.json(rows);
});

router.post("/", (req, res) => {
  const { errors, data } = check(req.body || {});
  if (errors.length) return res.status(400).json({ errors });

  const result = db
    .prepare(
      "INSERT INTO transactions (type, amount, category, date, note) VALUES (?, ?, ?, ?, ?)"
    )
    .run(data.type, data.amount, data.category, data.date, data.note);

  const created = db
    .prepare("SELECT * FROM transactions WHERE id = ?")
    .get(Number(result.lastInsertRowid));
  res.status(201).json(created);
});

router.put("/:id", (req, res) => {
  const id = parseId(req, res);
  if (id === null) return;

  const { errors, data } = check(req.body || {});
  if (errors.length) return res.status(400).json({ errors });

  const result = db
    .prepare(
      "UPDATE transactions SET type = ?, amount = ?, category = ?, date = ?, note = ? WHERE id = ?"
    )
    .run(data.type, data.amount, data.category, data.date, data.note, id);

  if (result.changes === 0) {
    return res.status(404).json({ error: "Transaction not found" });
  }
  res.json(db.prepare("SELECT * FROM transactions WHERE id = ?").get(id));
});

router.delete("/:id", (req, res) => {
  const id = parseId(req, res);
  if (id === null) return;

  const result = db.prepare("DELETE FROM transactions WHERE id = ?").run(id);
  if (result.changes === 0) {
    return res.status(404).json({ error: "Transaction not found" });
  }
  res.status(204).end();
});

module.exports = router;
const express = require("express");
const db = require("../db");
const { isRealDate } = require("../recurring");

const router = express.Router();

// user_id is never sent to the browser
const COLS = "id, type, amount, category, date, note, created_at";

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
  if (!isRealDate(date)) {
    errors.push("date must be a real date like 2026-12-01");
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
    .prepare(`SELECT ${COLS} FROM transactions WHERE user_id = ? ORDER BY date DESC, id DESC`)
    .all(req.user.id);
  res.json(rows);
});

router.post("/", (req, res) => {
  const { errors, data } = check(req.body || {});
  if (errors.length) return res.status(400).json({ errors });

  const result = db
    .prepare(
      "INSERT INTO transactions (user_id, type, amount, category, date, note) VALUES (?, ?, ?, ?, ?, ?)"
    )
    .run(req.user.id, data.type, data.amount, data.category, data.date, data.note);

  const created = db
    .prepare(`SELECT ${COLS} FROM transactions WHERE id = ? AND user_id = ?`)
    .get(Number(result.lastInsertRowid), req.user.id);
  res.status(201).json(created);
});

// bulk insert for the CSV import: every row is checked first, then all rows are saved
// together, so a bad file can never leave half of its rows behind
const MAX_IMPORT = 1000;

router.post("/import", (req, res) => {
  const rows = req.body && req.body.rows;
  if (!Array.isArray(rows) || rows.length === 0) {
    return res.status(400).json({ error: "rows must be a list with at least one transaction" });
  }
  if (rows.length > MAX_IMPORT) {
    return res.status(400).json({ error: `import at most ${MAX_IMPORT} transactions at a time` });
  }

  const clean = [];
  const problems = [];
  rows.forEach((row, i) => {
    const { errors, data } = check(row && typeof row === "object" ? row : {});
    if (errors.length) problems.push(`row ${i + 1}: ${errors.join(", ")}`);
    else clean.push(data);
  });
  if (problems.length) return res.status(400).json({ errors: problems.slice(0, 10) });

  const insert = db.prepare(
    "INSERT INTO transactions (user_id, type, amount, category, date, note) VALUES (?, ?, ?, ?, ?, ?)"
  );
  db.exec("BEGIN");
  try {
    for (const d of clean) insert.run(req.user.id, d.type, d.amount, d.category, d.date, d.note);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  res.status(201).json({ imported: clean.length });
});

// a row that belongs to someone else looks exactly like a row that doesn't exist (404)
router.put("/:id", (req, res) => {
  const id = parseId(req, res);
  if (id === null) return;

  const { errors, data } = check(req.body || {});
  if (errors.length) return res.status(400).json({ errors });

  const result = db
    .prepare(
      "UPDATE transactions SET type = ?, amount = ?, category = ?, date = ?, note = ? WHERE id = ? AND user_id = ?"
    )
    .run(data.type, data.amount, data.category, data.date, data.note, id, req.user.id);

  if (result.changes === 0) {
    return res.status(404).json({ error: "Transaction not found" });
  }
  res.json(
    db.prepare(`SELECT ${COLS} FROM transactions WHERE id = ? AND user_id = ?`).get(id, req.user.id)
  );
});

router.delete("/:id", (req, res) => {
  const id = parseId(req, res);
  if (id === null) return;

  const result = db
    .prepare("DELETE FROM transactions WHERE id = ? AND user_id = ?")
    .run(id, req.user.id);
  if (result.changes === 0) {
    return res.status(404).json({ error: "Transaction not found" });
  }
  res.status(204).end();
});

module.exports = router;
const db = require("./db");

const pad = (n) => String(n).padStart(2, "0");

function todayLocal() {
  return new Date().toLocaleDateString("en-CA");
}

// true only for real calendar dates, so 2026-02-31 is rejected
function isRealDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

// the nth monthly date counted from the start, clamped to the month's last day
function monthlyDate(start, n) {
  const [y, m, d] = start.split("-").map(Number);
  const total = m - 1 + n;
  const year = y + Math.floor(total / 12);
  const month = total % 12; // 0-based
  const lastDay = new Date(year, month + 1, 0).getDate();
  return `${year}-${pad(month + 1)}-${pad(Math.min(d, lastDay))}`;
}

function weeklyDate(start, n) {
  const [y, m, d] = start.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 7 * n)).toISOString().slice(0, 10);
}

function nthDate(rule, n) {
  return rule.frequency === "Weekly"
    ? weeklyDate(rule.start_date, n)
    : monthlyDate(rule.start_date, n);
}

// creates every transaction that is due up to today; returns how many
function generateDue() {
  const today = todayLocal();
  const rules = db.prepare("SELECT * FROM recurring").all();
  const insertTx = db.prepare(
    "INSERT INTO transactions (type, amount, category, date, note) VALUES (?, ?, ?, ?, ?)"
  );
  const saveCount = db.prepare("UPDATE recurring SET created_count = ? WHERE id = ?");
  let made = 0;

  db.exec("BEGIN");
  try {
    for (const r of rules) {
      let count = r.created_count;
      let due = nthDate(r, count);
      while (due <= today) {
        insertTx.run(r.type, r.amount, r.category, due, r.note);
        count++;
        made++;
        due = nthDate(r, count);
      }
      if (count !== r.created_count) saveCount.run(count, r.id);
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  return made;
}

module.exports = { generateDue, nthDate, isRealDate, todayLocal };
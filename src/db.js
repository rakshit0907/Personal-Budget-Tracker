const { DatabaseSync } = require("node:sqlite");
const fs = require("fs");
const path = require("path");

const dir = path.join(__dirname, "..", "data");
fs.mkdirSync(dir, { recursive: true });

const db = new DatabaseSync(path.join(dir, "budget.db"));

// databases made before accounts existed have no user_id column
const old = db.prepare("PRAGMA table_info(transactions)").all();
if (old.length > 0 && !old.some((c) => c.name === "user_id")) {
  throw new Error(
    "This database was created before user accounts. Stop the server, delete data/budget.db and start again."
  );
}

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )
`);

// accounts made before currencies existed get the columns added here
const userColumns = db.prepare("PRAGMA table_info(users)").all().map((c) => c.name);
if (!userColumns.includes("base_currency")) {
  db.exec("ALTER TABLE users ADD COLUMN base_currency TEXT NOT NULL DEFAULT ''");
}
if (!userColumns.includes("display_currency")) {
  db.exec("ALTER TABLE users ADD COLUMN display_currency TEXT NOT NULL DEFAULT ''");
}

// one row: the latest exchange rates (USD based), kept so we ask the provider about once a day
db.exec(`
  CREATE TABLE IF NOT EXISTS fx (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    rates TEXT NOT NULL,
    as_of TEXT NOT NULL,
    fetched_at INTEGER NOT NULL,
    next_update INTEGER NOT NULL
  )
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  )
`);

// every row below belongs to one user; deleting a user deletes their rows too
db.exec(`
  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('Income', 'Expense')),
    amount REAL NOT NULL CHECK (amount > 0),
    category TEXT NOT NULL,
    date TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )
`);
db.exec("CREATE INDEX IF NOT EXISTS idx_transactions_user ON transactions (user_id, date)");

db.exec(`
  CREATE TABLE IF NOT EXISTS budgets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category TEXT NOT NULL COLLATE NOCASE,
    monthly_limit REAL NOT NULL CHECK (monthly_limit > 0),
    UNIQUE (user_id, category)
  )
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS recurring (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('Income', 'Expense')),
    amount REAL NOT NULL CHECK (amount > 0),
    category TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    frequency TEXT NOT NULL CHECK (frequency IN ('Monthly', 'Weekly')),
    start_date TEXT NOT NULL,
    created_count INTEGER NOT NULL DEFAULT 0
  )
`);

module.exports = db;
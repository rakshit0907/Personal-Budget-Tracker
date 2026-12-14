const crypto = require("crypto");
const { promisify } = require("util");
const db = require("./db");

const scrypt = promisify(crypto.scrypt);

const COOKIE = "sid";
const SESSION_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const cookieOptions = () => ({
  httpOnly: true, // page scripts can't read it, so XSS can't steal the session
  sameSite: "lax", // not sent on cross-site POSTs
  secure: process.env.NODE_ENV === "production", // https only once deployed
  path: "/",
});

// ---------- passwords ----------
async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return salt.toString("hex") + ":" + hash.toString("hex");
}

async function verifyPassword(password, stored) {
  const [saltHex, hashHex] = stored.split(":");
  const expected = Buffer.from(hashHex, "hex");
  const actual = await scrypt(password, Buffer.from(saltHex, "hex"), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

// used when the email doesn't exist, so a login takes about as long either way
const dummyHash = hashPassword("this-is-not-a-real-password");
async function fakeVerify(password) {
  await verifyPassword(password, await dummyHash);
}

// ---------- sessions ----------
// only a hash of the token is stored, so a leaked database can't be used to log in
const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

function parseCookies(header = "") {
  const out = {};
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

function startSession(res, userId) {
  db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(Date.now());

  const token = crypto.randomBytes(32).toString("hex");
  db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(
    hashToken(token),
    userId,
    Date.now() + SESSION_MS
  );
  res.cookie(COOKIE, token, { ...cookieOptions(), maxAge: SESSION_MS });
}

function endSession(req, res) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (token) db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
  res.clearCookie(COOKIE, cookieOptions());
}

function currentUser(req) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (!token) return null;

  const row = db
    .prepare(
      `SELECT users.id, users.email, sessions.expires_at
       FROM sessions JOIN users ON users.id = sessions.user_id
       WHERE sessions.token_hash = ?`
    )
    .get(hashToken(token));
  if (!row) return null;

  if (row.expires_at < Date.now()) {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
    return null;
  }
  return { id: row.id, email: row.email };
}

// ---------- middleware ----------
function requireAuth(req, res, next) {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: "Please log in" });
  req.user = user;
  next();
}

// refuse state-changing requests that come from another website
function sameOrigin(req, res, next) {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return next();

  const origin = req.get("origin");
  if (origin) {
    let ok = false;
    try {
      ok = new URL(origin).host === req.get("host");
    } catch {
      ok = false;
    }
    if (!ok) return res.status(403).json({ error: "Cross-site request blocked" });
  }
  next();
}

module.exports = {
  hashPassword,
  verifyPassword,
  fakeVerify,
  startSession,
  endSession,
  currentUser,
  requireAuth,
  sameOrigin,
};
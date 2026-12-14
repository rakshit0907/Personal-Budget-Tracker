const express = require("express");
const { rateLimit } = require("express-rate-limit");
const db = require("../db");
const {
  hashPassword,
  verifyPassword,
  fakeVerify,
  startSession,
  endSession,
  requireAuth,
} = require("../auth");

const router = express.Router();

// slows down password guessing: 20 tries per 15 minutes per address
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many attempts. Try again in a few minutes." },
});

function readCredentials(body) {
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  return { email, password };
}

router.post("/register", limiter, async (req, res, next) => {
  try {
    const { email, password } = readCredentials(req.body || {});

    const errors = [];
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      errors.push("enter a valid email address");
    }
    if (password.length < 8) errors.push("password must be at least 8 characters");
    if (password.length > 128) errors.push("password is too long (max 128 characters)");
    if (errors.length) return res.status(400).json({ errors });

    if (db.prepare("SELECT 1 FROM users WHERE email = ?").get(email)) {
      return res.status(409).json({ error: "An account with this email already exists" });
    }

    const hash = await hashPassword(password);
    let id;
    try {
      const result = db
        .prepare("INSERT INTO users (email, password_hash) VALUES (?, ?)")
        .run(email, hash);
      id = Number(result.lastInsertRowid);
    } catch (err) {
      // two sign-ups with the same email at the same moment
      if (String(err.message).includes("UNIQUE")) {
        return res.status(409).json({ error: "An account with this email already exists" });
      }
      throw err;
    }

    startSession(res, id);
    res.status(201).json({ id, email });
  } catch (err) {
    next(err);
  }
});

router.post("/login", limiter, async (req, res, next) => {
  try {
    const { email, password } = readCredentials(req.body || {});
    const bad = () => res.status(401).json({ error: "Wrong email or password" });

    if (!email || !password || password.length > 128) return bad();

    const user = db.prepare("SELECT id, email, password_hash FROM users WHERE email = ?").get(email);
    if (!user) {
      await fakeVerify(password);
      return bad();
    }
    if (!(await verifyPassword(password, user.password_hash))) return bad();

    startSession(res, user.id);
    res.json({ id: user.id, email: user.email });
  } catch (err) {
    next(err);
  }
});

router.post("/logout", (req, res) => {
  endSession(req, res);
  res.status(204).end();
});

router.get("/me", requireAuth, (req, res) => {
  res.json(req.user);
});

module.exports = router;
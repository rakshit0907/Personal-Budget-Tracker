const express = require("express");
const db = require("../db");
const { CODES } = require("../currencies");

const router = express.Router();

const valid = (c) => typeof c === "string" && (c === "" || CODES.includes(c));

// baseCurrency: what the numbers you enter are in ("" = not set)
// displayCurrency: what you want to see ("" = plain numbers)
router.put("/", (req, res) => {
  const { baseCurrency, displayCurrency } = req.body || {};
  if (!valid(baseCurrency) || !valid(displayCurrency)) {
    return res.status(400).json({ error: "Choose the currencies from the list" });
  }

  db.prepare("UPDATE users SET base_currency = ?, display_currency = ? WHERE id = ?").run(
    baseCurrency,
    displayCurrency,
    req.user.id
  );
  res.json({ baseCurrency, displayCurrency });
});

module.exports = router;
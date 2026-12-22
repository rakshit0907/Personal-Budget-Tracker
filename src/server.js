require("dotenv").config();
const express = require("express");
const path = require("path");
const db = require("./db");
const rates = require("./rates");
const { sameOrigin, requireAuth, currentUser } = require("./auth");

const app = express();
const PORT = process.env.PORT || 3000;

app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));

// The page loads this first, so it knows the person's currency choices and the exchange rates
// before anything is drawn. Not logged in (or a script from another site, which carries no
// cookie) gets null. It must come before express.static.
app.get("/settings.js", async (req, res, next) => {
  try {
    const user = currentUser(req);
    let settings = null;

    if (user) {
      const row = db
        .prepare("SELECT base_currency, display_currency FROM users WHERE id = ?")
        .get(user.id);
      // only wait for the rates provider if this person actually needs a conversion
      const converting = row.base_currency && row.display_currency && row.base_currency !== row.display_currency;
      settings = {
        baseCurrency: row.base_currency,
        displayCurrency: row.display_currency,
        rates: await rates.current({ wait: Boolean(converting) }),
      };
    }

    res.set({ "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" });
    res.send("window.APP_SETTINGS = " + JSON.stringify(settings) + ";");
  } catch (err) {
    next(err);
  }
});

app.use(express.static(path.join(__dirname, "..", "public")));

app.use("/api", sameOrigin);
app.use("/api/auth", require("./routes/auth"));

// everything below needs a logged-in user
app.use("/api/settings", requireAuth, require("./routes/settings"));

// used by the currency dialog when the page loaded without rates (nobody had needed them yet)
app.get("/api/rates", requireAuth, async (req, res, next) => {
  try {
    res.json({ rates: await rates.current({ wait: true }) });
  } catch (err) {
    next(err);
  }
});

app.use("/api/transactions", requireAuth, require("./routes/transactions"));
app.use("/api/budgets", requireAuth, require("./routes/budgets"));
app.use("/api/recurring", requireAuth, require("./routes/recurring"));

app.use("/api", (req, res) => {
  res.status(404).json({ error: "Route not found" });
});

app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Request body is not valid JSON" });
  }
  console.error(err);
  res.status(500).json({ error: "Something went wrong on the server" });
});

try {
  const made = require("./recurring").generateDue();
  if (made) console.log(`Created ${made} recurring transaction(s)`);
} catch (err) {
  console.error("Could not create recurring transactions:", err);
}

app.listen(PORT, () => console.log(`Server running at http://localhost:${PORT}`));
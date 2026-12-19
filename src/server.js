require("dotenv").config();
const express = require("express");
const path = require("path");
const { sameOrigin, requireAuth } = require("./auth");

const app = express();
const PORT = process.env.PORT || 3000;

app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "..", "public")));

app.use("/api", sameOrigin);
app.use("/api/auth", require("./routes/auth"));

// everything below needs a logged-in user
app.use("/api/transactions", requireAuth, require("./routes/transactions"));
app.use("/api/budgets", requireAuth, require("./routes/budgets"));
app.use("/api/recurring", requireAuth, require("./routes/recurring-routes"));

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
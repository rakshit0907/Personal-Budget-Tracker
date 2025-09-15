const express = require("express");
const path = require("path");
const app = express();
const PORT = 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

let incomes = [];
let expenses = [];

// ---------- INCOME ----------
app.post("/add-income", (req, res) => {
  const { amount, source, date, note } = req.body;
  incomes.push({ amount, source, date, note });
  res.json({ message: "Income added successfully!", incomes });
});

app.get("/incomes", (req, res) => {
  res.json(incomes);
});

app.put("/edit-income/:index", (req, res) => {
  const idx = parseInt(req.params.index, 10);
  const { amount, source, date, note } = req.body;
  if (idx >= 0 && idx < incomes.length) {
    incomes[idx] = { amount, source, date, note };
    res.json({ message: "Income updated!", incomes });
  } else {
    res.status(404).json({ message: "Income not found" });
  }
});

// ---------- EXPENSE ----------
app.post("/add-expense", (req, res) => {
  const { amount, category, date, note } = req.body;
  expenses.push({ amount, category, date, note });
  res.json({ message: "Expense added successfully!", expenses });
});

app.get("/expenses", (req, res) => {
  res.json(expenses);
});

app.put("/edit-expense/:index", (req, res) => {
  const idx = parseInt(req.params.index, 10);
  const { amount, category, date, note } = req.body;
  if (idx >= 0 && idx < expenses.length) {
    expenses[idx] = { amount, category, date, note };
    res.json({ message: "Expense updated!", expenses });
  } else {
    res.status(404).json({ message: "Expense not found" });
  }
});
// ✅ Allow browser to access node_modules (for Chart.js)
app.use('/node_modules', express.static('node_modules'));

// ---------- START SERVER ----------
app.listen(PORT, () => console.log(`Server running at http://localhost:${PORT}`));

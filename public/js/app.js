const CATEGORIES = {
  Income: ["Salary", "Freelance", "Gift", "Other"],
  Expense: ["Food", "Transport", "Rent", "Bills", "Shopping", "Entertainment", "Health", "Other"],
};

let transactions = [];
let editingId = null;
let budgetChart, categoryChart;

const form = document.getElementById("txForm");
const amountInput = document.getElementById("amount");
const typeInput = document.getElementById("type");
const categoryInput = document.getElementById("category");
const dateInput = document.getElementById("date");
const noteInput = document.getElementById("note");
const submitBtn = document.getElementById("submitBtn");
const cancelBtn = document.getElementById("cancelBtn");
const errorBox = document.getElementById("formError");
const tableBody = document.getElementById("transactionTable");

Chart.defaults.font.family = '"IBM Plex Sans", system-ui, sans-serif';
Chart.defaults.color = "#F2F4F1";
Chart.defaults.borderColor = "rgba(242, 244, 241, 0.12)";

// ---------- helpers ----------
async function api(path, options = {}) {
  const res = await fetch("/api/transactions" + path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (res.status === 204) return null;
  const data = await res.json();
  if (!res.ok) throw new Error((data.errors || [data.error]).join(", "));
  return data;
}

function money(n) {
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function today() {
  // local date, not UTC, so it doesn't flip to yesterday early in the morning
  return new Date().toLocaleDateString("en-CA");
}

function showError(message) {
  errorBox.textContent = message;
}

function fillCategories(type, selected) {
  const names = [...CATEGORIES[type]];
  if (selected && !names.includes(selected)) names.push(selected);

  categoryInput.innerHTML = "";
  names.forEach((name) => {
    const opt = document.createElement("option");
    opt.value = name;
    opt.textContent = name;
    categoryInput.appendChild(opt);
  });
  if (selected) categoryInput.value = selected;
}

function resetForm() {
  editingId = null;
  form.reset();
  typeInput.value = "Expense";
  fillCategories("Expense");
  dateInput.value = today();
  submitBtn.textContent = "Add transaction";
  cancelBtn.hidden = true;
  showError("");
}

// ---------- load and save ----------
async function load() {
  try {
    transactions = await api("");
    render();
  } catch (err) {
    showError("Could not load transactions: " + err.message);
  }
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  showError("");

  const payload = {
    type: typeInput.value,
    amount: amountInput.value,
    category: categoryInput.value,
    date: dateInput.value,
    note: noteInput.value,
  };

  try {
    if (editingId) {
      await api("/" + editingId, { method: "PUT", body: JSON.stringify(payload) });
    } else {
      await api("", { method: "POST", body: JSON.stringify(payload) });
    }
    resetForm();
    await load();
  } catch (err) {
    showError(err.message);
  }
});

typeInput.addEventListener("change", () => fillCategories(typeInput.value));
cancelBtn.addEventListener("click", resetForm);

function startEdit(id) {
  const t = transactions.find((x) => x.id === id);
  if (!t) return;

  editingId = id;
  typeInput.value = t.type;
  fillCategories(t.type, t.category);
  amountInput.value = t.amount;
  dateInput.value = t.date;
  noteInput.value = t.note;
  submitBtn.textContent = "Save changes";
  cancelBtn.hidden = false;
  showError("");
  form.scrollIntoView({ behavior: "smooth", block: "center" });
}

async function removeTransaction(id) {
  if (!confirm("Delete this transaction?")) return;
  try {
    await api("/" + id, { method: "DELETE" });
    if (editingId === id) resetForm();
    await load();
  } catch (err) {
    showError(err.message);
  }
}

tableBody.addEventListener("click", (e) => {
  const btn = e.target.closest("button");
  if (!btn) return;
  const id = Number(btn.dataset.id);
  if (btn.dataset.action === "edit") startEdit(id);
  if (btn.dataset.action === "delete") removeTransaction(id);
});

// ---------- drawing ----------
function cell(text, className) {
  const td = document.createElement("td");
  td.textContent = text; // textContent, so a note can never inject HTML
  if (className) td.className = className;
  return td;
}

function actionButton(label, action, id, extraClass) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "btn btn-row " + extraClass;
  b.textContent = label;
  b.dataset.action = action;
  b.dataset.id = id;
  return b;
}

function renderTable() {
  tableBody.innerHTML = "";

  if (transactions.length === 0) {
    const tr = document.createElement("tr");
    const td = cell("No transactions yet. Add your first one above.", "empty");
    td.colSpan = 5;
    tr.appendChild(td);
    tableBody.appendChild(tr);
    return;
  }

  transactions.forEach((t) => {
    const tr = document.createElement("tr");
    const isIncome = t.type === "Income";
    const sign = isIncome ? "+ " : "\u2212 ";

    tr.appendChild(cell(t.date));
    tr.appendChild(cell(t.category));
    tr.appendChild(cell(t.note));
    tr.appendChild(cell(sign + money(t.amount), "amount " + (isIncome ? "income" : "expense")));

    const actions = document.createElement("td");
    actions.className = "actions";
    actions.appendChild(actionButton("Edit", "edit", t.id, "edit me-1"));
    actions.appendChild(actionButton("Delete", "delete", t.id, "delete"));
    tr.appendChild(actions);

    tableBody.appendChild(tr);
  });
}

function renderSummary() {
  let income = 0;
  let expense = 0;
  transactions.forEach((t) => {
    if (t.type === "Income") income += t.amount;
    else expense += t.amount;
  });

  document.getElementById("totalIncome").textContent = money(income);
  document.getElementById("totalExpense").textContent = money(expense);
  document.getElementById("balance").textContent = money(income - expense);
}

function renderCharts() {
  // by date, oldest first so the balance line reads left to right
  const byDate = {};
  transactions.forEach((t) => {
    if (!byDate[t.date]) byDate[t.date] = { Income: 0, Expense: 0 };
    byDate[t.date][t.type] += t.amount;
  });

  const dates = Object.keys(byDate).sort();
  const incomeData = dates.map((d) => byDate[d].Income);
  const expenseData = dates.map((d) => byDate[d].Expense);
  let running = 0;
  const balanceData = dates.map((d, i) => (running += incomeData[i] - expenseData[i]));

  if (budgetChart) budgetChart.destroy();
  budgetChart = new Chart(document.getElementById("budgetChart"), {
    type: "bar",
    data: {
      labels: dates,
      datasets: [
        { label: "Income", data: incomeData, backgroundColor: "#FFC928" },
        { label: "Expense", data: expenseData, backgroundColor: "#F2F4F1" },
        {
          label: "Balance",
          data: balanceData,
          type: "line",
          borderColor: "#8E918C",
          borderDash: [6, 4],
          borderWidth: 2,
          pointRadius: 3,
          tension: 0.25,
        },
      ],
    },
    options: {
      responsive: true,
      plugins: { legend: { position: "top" } },
      scales: { y: { beginAtZero: true } },
    },
  });

  // expenses only, grouped by category
  const byCategory = {};
  transactions
    .filter((t) => t.type === "Expense")
    .forEach((t) => {
      byCategory[t.category] = (byCategory[t.category] || 0) + t.amount;
    });

  const names = Object.keys(byCategory);
  const shades = ["#FFC928", "#F2F4F1", "#8E918C", "#E5AF0F", "#C9CCC6", "#5A5C61", "#FFE08A", "#3A3C41"];

  if (categoryChart) categoryChart.destroy();
  categoryChart = new Chart(document.getElementById("categoryChart"), {
    type: "pie",
    data: {
      labels: names,
      datasets: [
        {
          data: names.map((n) => byCategory[n]),
          backgroundColor: names.map((n, i) => shades[i % shades.length]),
          borderColor: "#1C1D20",
          borderWidth: 2,
        },
      ],
    },
    options: { responsive: true, plugins: { legend: { position: "bottom" } } },
  });
}

function render() {
  renderTable();
  renderSummary();
  renderCharts();
}

// ---------- csv ----------
function csvCell(value) {
  let s = String(value);
  // stop Excel from running a note like =SUM(...) as a formula
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}

document.getElementById("exportBtn").addEventListener("click", () => {
  const rows = [["Date", "Type", "Category", "Amount", "Note"]];
  transactions.forEach((t) => rows.push([t.date, t.type, t.category, t.amount, t.note]));

  const csv = "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));

  const a = document.createElement("a");
  a.href = url;
  a.download = "transactions.csv";
  a.click();
  URL.revokeObjectURL(url);
});

// ---------- start ----------
resetForm();
load();
const DEFAULT_CATEGORIES = {
  Income: ["Salary", "Freelance", "Gift", "Other"],
  Expense: ["Food", "Transport", "Rent", "Bills", "Shopping", "Entertainment", "Health", "Other"],
};
const PAGE_SIZE = 10;

let transactions = [];
let editingId = null;
let page = 1;
let budgetChart, categoryChart;

const form = document.getElementById("txForm");
const amountInput = document.getElementById("amount");
const typeInput = document.getElementById("type");
const categoryInput = document.getElementById("category");
const categoryList = document.getElementById("categoryList");
const dateInput = document.getElementById("date");
const noteInput = document.getElementById("note");
const submitBtn = document.getElementById("submitBtn");
const cancelBtn = document.getElementById("cancelBtn");
const errorBox = document.getElementById("formError");
const tableBody = document.getElementById("transactionTable");

const searchInput = document.getElementById("search");
const filterType = document.getElementById("filterType");
const filterCategory = document.getElementById("filterCategory");
const fromDate = document.getElementById("fromDate");
const toDate = document.getElementById("toDate");
const sortBy = document.getElementById("sortBy");
const prevBtn = document.getElementById("prevPage");
const nextBtn = document.getElementById("nextPage");
const pageInfo = document.getElementById("pageInfo");
const resultInfo = document.getElementById("resultInfo");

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
  return Money.format(n);
}

function today() {
  // local date, not UTC, so it doesn't flip to yesterday early in the morning
  return new Date().toLocaleDateString("en-CA");
}

function showError(message) {
  errorBox.textContent = message;
}

// ---------- categories ----------
// suggestions = the defaults for this type + anything you've already used
function updateCategorySuggestions() {
  const type = typeInput.value;
  const used = transactions.filter((t) => t.type === type).map((t) => t.category);
  const names = [...new Set([...DEFAULT_CATEGORIES[type], ...used])];

  categoryList.innerHTML = "";
  names.forEach((name) => {
    const opt = document.createElement("option");
    opt.value = name;
    categoryList.appendChild(opt);
  });
}

// "food" typed by hand becomes the existing "Food" instead of a duplicate
function tidyCategory(value) {
  const typed = value.trim();
  const known = [...categoryList.options].map((o) => o.value);
  return known.find((n) => n.toLowerCase() === typed.toLowerCase()) || typed;
}

function updateCategoryFilter() {
  const current = filterCategory.value;
  const names = [...new Set(transactions.map((t) => t.category))].sort((a, b) =>
    a.localeCompare(b)
  );

  filterCategory.innerHTML = "";
  const all = document.createElement("option");
  all.value = "";
  all.textContent = "All categories";
  filterCategory.appendChild(all);

  names.forEach((name) => {
    const opt = document.createElement("option");
    opt.value = name;
    opt.textContent = name;
    filterCategory.appendChild(opt);
  });
  filterCategory.value = names.includes(current) ? current : "";
}

// ---------- form ----------
function resetForm() {
  editingId = null;
  form.reset();
  typeInput.value = "Expense";
  categoryInput.value = "";
  updateCategorySuggestions();
  dateInput.value = today();
  submitBtn.textContent = "Add transaction";
  cancelBtn.hidden = true;
  showError("");
}

async function load() {
  try {
    transactions = await api("");
    Budgets.update(transactions);
    Recurring.update(transactions);
    Analytics.update(transactions);
    updateCategorySuggestions();
    updateCategoryFilter();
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
    category: tidyCategory(categoryInput.value),
    date: dateInput.value,
    note: noteInput.value,
  };

  try {
    const wasEditing = editingId !== null;
    if (wasEditing) {
      await api("/" + editingId, { method: "PUT", body: JSON.stringify(payload) });
    } else {
      await api("", { method: "POST", body: JSON.stringify(payload) });
      page = 1;
    }
    resetForm();
    await load();
  } catch (err) {
    showError(err.message);
  }
});

typeInput.addEventListener("change", () => {
  categoryInput.value = "";
  updateCategorySuggestions();
});
cancelBtn.addEventListener("click", resetForm);

function startEdit(id) {
  const t = transactions.find((x) => x.id === id);
  if (!t) return;

  editingId = id;
  typeInput.value = t.type;
  updateCategorySuggestions();
  categoryInput.value = t.category;
  amountInput.value = t.amount;
  dateInput.value = t.date;
  noteInput.value = t.note;
  submitBtn.textContent = "Save changes";
  cancelBtn.hidden = false;
  showError("");
  form.scrollIntoView({ behavior: "smooth", block: "center" });
}

async function removeTransaction(id) {
  if (!(await Toast.confirm("Delete this transaction?"))) return;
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

// ---------- filtering, sorting, paging ----------
function getFiltered() {
  const q = searchInput.value.trim().toLowerCase();
  const type = filterType.value;
  const cat = filterCategory.value;
  const from = fromDate.value;
  const to = toDate.value;

  const list = transactions.filter((t) => {
    if (type && t.type !== type) return false;
    if (cat && t.category !== cat) return false;
    if (from && t.date < from) return false; // dates are yyyy-mm-dd, so plain
    if (to && t.date > to) return false; // string comparison works
    if (q && !t.note.toLowerCase().includes(q) && !t.category.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  const sorters = {
    newest: (a, b) => b.date.localeCompare(a.date) || b.id - a.id,
    oldest: (a, b) => a.date.localeCompare(b.date) || a.id - b.id,
    high: (a, b) => b.amount - a.amount,
    low: (a, b) => a.amount - b.amount,
  };
  return list.sort(sorters[sortBy.value]);
}

[searchInput, filterType, filterCategory, fromDate, toDate, sortBy].forEach((el) => {
  el.addEventListener("input", () => {
    page = 1;
    render();
  });
});

document.getElementById("clearFilters").addEventListener("click", () => {
  searchInput.value = "";
  filterType.value = "";
  filterCategory.value = "";
  fromDate.value = "";
  toDate.value = "";
  sortBy.value = "newest";
  page = 1;
  render();
});

prevBtn.addEventListener("click", () => {
  page--;
  render();
});
nextBtn.addEventListener("click", () => {
  page++;
  render();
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

function renderTable(rows) {
  tableBody.innerHTML = "";

  if (rows.length === 0) {
    const message =
      transactions.length === 0
        ? "No transactions yet. Add your first one above."
        : "Nothing matches these filters.";
    const tr = document.createElement("tr");
    const td = cell(message, "empty");
    td.colSpan = 5;
    tr.appendChild(td);
    tableBody.appendChild(tr);
    return;
  }

  rows.forEach((t) => {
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

function renderPager(matches, pages) {
  const word = (n) => (n === 1 ? "transaction" : "transactions");
  resultInfo.textContent =
    matches === transactions.length
      ? `${matches} ${word(matches)}`
      : `${matches} of ${transactions.length} ${word(transactions.length)}`;

  pageInfo.textContent = `${page} / ${pages}`;
  prevBtn.disabled = page <= 1;
  nextBtn.disabled = page >= pages;
}

function renderSummary(list) {
  let income = 0;
  let expense = 0;
  list.forEach((t) => {
    if (t.type === "Income") income += t.amount;
    else expense += t.amount;
  });

  document.getElementById("totalIncome").textContent = money(income);
  document.getElementById("totalExpense").textContent = money(expense);
  document.getElementById("balance").textContent = money(income - expense);
}

// charts are created once, then only their data is swapped
function makeCharts() {
  budgetChart = new Chart(document.getElementById("budgetChart"), {
    type: "bar",
    data: {
      labels: [],
      datasets: [
        { label: "Income", data: [], backgroundColor: "#F28C28" },
        { label: "Expense", data: [], backgroundColor: "#F2F4F1" },
        {
          label: "Balance",
          data: [],
          type: "line",
          borderColor: "rgba(242,244, 241, 0.6)",
          borderDash: [6, 4],
          borderWidth: 2,
          pointRadius: 3,
          tension: 0.25,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: "top", labels: { boxWidth: 12 } }, tooltip: { callbacks: { label: Money.tooltipLabel } } },
      scales: { y: { beginAtZero: true } },
    },
  });

  categoryChart = new Chart(document.getElementById("categoryChart"), {
    type: "pie",
    data: {
      labels: [],
      datasets: [{ data: [], backgroundColor: [], borderColor: "#0F5C45", borderWidth: 2 }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: "bottom", labels: { boxWidth: 12 } }, tooltip: { callbacks: { label: Money.tooltipLabel } } },
    },
  });
}

function renderCharts(list) {
  // by date, oldest first so the balance line reads left to right
  const byDate = {};
  list.forEach((t) => {
    if (!byDate[t.date]) byDate[t.date] = { Income: 0, Expense: 0 };
    byDate[t.date][t.type] += t.amount;
  });

  const dates = Object.keys(byDate).sort();
  const incomeData = dates.map((d) => Money.convert(byDate[d].Income));
const expenseData = dates.map((d) => Money.convert(byDate[d].Expense));
  let running = 0;
  const balanceData = dates.map((d, i) => (running += incomeData[i] - expenseData[i]));

  budgetChart.data.labels = dates;
  budgetChart.data.datasets[0].data = incomeData;
  budgetChart.data.datasets[1].data = expenseData;
  budgetChart.data.datasets[2].data = balanceData;
  budgetChart.update();

  // expenses only, grouped by category
  const byCategory = {};
  list
    .filter((t) => t.type === "Expense")
    .forEach((t) => {
      byCategory[t.category] = (byCategory[t.category] || 0) + t.amount;
    });

  const names = Object.keys(byCategory);
  const shades = ["#F28C28", "#F2F4F1", "#7FB8A4", "#F7B56B", "#B9D6CB", "#3E8C73", "#FAD7A8", "#0A3D2E"];

  categoryChart.data.labels = names;
  categoryChart.data.datasets[0].data = names.map((n) => Money.convert(byCategory[n]));
  categoryChart.data.datasets[0].backgroundColor = names.map((n, i) => shades[i % shades.length]);
  categoryChart.update();
}

function render() {
  const filtered = getFiltered();
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  if (page > pages) page = pages;

  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  renderTable(visible);
  renderPager(filtered.length, pages);
  renderSummary(filtered);
  renderCharts(filtered);
}

// ---------- csv ----------
function csvCell(value) {
  let s = String(value);
  // stop Excel from running a note like =SUM(...) as a formula
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}

// exports whatever the filters currently match, across all pages
document.getElementById("exportBtn").addEventListener("click", () => {
  const rows = [["Date", "Type", "Category", "Amount", "Note"]];
  getFiltered().forEach((t) => rows.push([t.date, t.type, t.category, t.amount, t.note]));

  const csv = "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));

  const a = document.createElement("a");
  a.href = url;
  a.download = "transactions.csv";
  a.click();
  URL.revokeObjectURL(url);
});

// ---------- start ----------
makeCharts();
resetForm();
document.addEventListener("transactions-changed", load);
Recurring.run().finally(load);
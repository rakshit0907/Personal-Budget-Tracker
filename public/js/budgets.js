const Budgets = (() => {
  let budgets = [];
  let txs = [];

  const form = document.getElementById("budgetForm");
  const categoryInput = document.getElementById("budgetCategory");
  const limitInput = document.getElementById("budgetLimit");
  const categoryList = document.getElementById("budgetCategoryList");
  const errorBox = document.getElementById("budgetError");
  const monthInput = document.getElementById("budgetMonth");
  const list = document.getElementById("budgetList");
  const notices = document.getElementById("budgetNotices");

  // local year-month like "2026-12"
  const thisMonth = () => new Date().toLocaleDateString("en-CA").slice(0, 7);
  monthInput.value = thisMonth();

  // some browsers show a plain text box for month inputs, so check the value
  function chosenMonth() {
    return /^\d{4}-\d{2}$/.test(monthInput.value) ? monthInput.value : thisMonth();
  }

  async function api(path, options = {}) {
    const res = await fetch("/api/budgets" + path, {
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

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text; // textContent, never innerHTML
    return node;
  }

  function spentIn(category, month) {
    const key = category.toLowerCase();
    const sum = txs
      .filter(
        (t) =>
          t.type === "Expense" &&
          t.date.startsWith(month) &&
          t.category.toLowerCase() === key
      )
      .reduce((total, t) => total + t.amount, 0);
    return Math.round(sum * 100) / 100;
  }

  function describe(budget, month) {
    const spent = spentIn(budget.category, month);
    const pct = (spent / budget.monthly_limit) * 100;
    const state = spent > budget.monthly_limit ? "over" : pct >= 80 ? "warn" : "ok";
    return { spent, pct, state, left: budget.monthly_limit - spent };
  }

  // suggestions come from the expense categories you already use
  function updateSuggestions() {
    const names = [...new Set(txs.filter((t) => t.type === "Expense").map((t) => t.category))];
    categoryList.innerHTML = "";
    names.forEach((name) => {
      const opt = document.createElement("option");
      opt.value = name;
      categoryList.appendChild(opt);
    });
  }

  // "food" typed by hand becomes the existing "Food"
  function tidy(value) {
    const typed = value.trim();
    const known = [...categoryList.options].map((o) => o.value);
    return known.find((n) => n.toLowerCase() === typed.toLowerCase()) || typed;
  }

  // warnings are always about the current month, whatever month is shown below
  function renderNotices() {
    notices.innerHTML = "";
    const month = thisMonth();

    budgets
      .map((b) => ({ b, d: describe(b, month) }))
      .filter((x) => x.d.state !== "ok")
      .sort((a, c) => (a.d.state === "over" ? -1 : 1) - (c.d.state === "over" ? -1 : 1))
      .forEach(({ b, d }) => {
        const message =
          d.state === "over"
            ? `${b.category}: over budget by ${money(d.spent - b.monthly_limit)}`
            : `${b.category}: ${Math.floor(d.pct)}% of this month's budget used`;
        notices.appendChild(el("div", "notice", message));
      });
  }

  function renderList() {
    list.innerHTML = "";

    if (budgets.length === 0) {
      list.appendChild(el("p", "empty-note", "No budgets yet. Set a limit for a category above."));
      return;
    }

    const month = chosenMonth();

    budgets.forEach((b) => {
      const d = describe(b, month);
      const row = el("div", "budget " + d.state);

      const head = el("div", "budget-head");
      head.appendChild(el("span", "budget-name", b.category));
      head.appendChild(el("span", "budget-nums", `${money(d.spent)} / ${money(b.monthly_limit)}`));
      row.appendChild(head);

      const bar = el("div", "bar");
      const fill = el("div", "bar-fill");
      fill.style.width = Math.min(100, d.pct) + "%";
      bar.appendChild(fill);
      row.appendChild(bar);

      const foot = el("div", "budget-foot");
      const status =
        d.state === "over"
          ? `Over by ${money(d.spent - b.monthly_limit)}`
          : `${Math.floor(d.pct)}% used \u00B7 ${money(d.left)} left`;
      foot.appendChild(el("span", "budget-status", status));

      const actions = el("span", "budget-actions");
      [["Edit", "edit"], ["Remove", "remove"]].forEach(([label, action]) => {
        const btn = el("button", "btn btn-row", label);
        btn.type = "button";
        btn.dataset.action = action;
        btn.dataset.id = b.id;
        actions.appendChild(btn);
      });
      foot.appendChild(actions);

      row.appendChild(foot);
      list.appendChild(row);
    });
  }

  function render() {
    updateSuggestions();
    renderNotices();
    renderList();
  }

  async function loadBudgets() {
    try {
      budgets = await api("");
      render();
    } catch (err) {
      errorBox.textContent = "Could not load budgets: " + err.message;
    }
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorBox.textContent = "";
    try {
      await api("", {
        method: "POST",
        body: JSON.stringify({
          category: tidy(categoryInput.value),
          monthly_limit: limitInput.value,
        }),
      });
      form.reset();
      await loadBudgets();
    } catch (err) {
      errorBox.textContent = err.message;
    }
  });

  list.addEventListener("click", async (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    const budget = budgets.find((b) => b.id === Number(btn.dataset.id));
    if (!budget) return;

    if (btn.dataset.action === "edit") {
      categoryInput.value = budget.category;
      limitInput.value = budget.monthly_limit;
      limitInput.focus();
      form.scrollIntoView({ behavior: "smooth", block: "center" });
    }

    if (btn.dataset.action === "remove") {
      if (!confirm(`Remove the budget for ${budget.category}?`)) return;
      try {
        await api("/" + budget.id, { method: "DELETE" });
        await loadBudgets();
      } catch (err) {
        errorBox.textContent = err.message;
      }
    }
  });

  monthInput.addEventListener("input", renderList);

  loadBudgets();

  return {
    // app.js calls this whenever the transactions change
    update(list) {
      txs = list;
      render();
    },
  };
})();
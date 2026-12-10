const Recurring = (() => {
  let rules = [];
  let txs = [];

  const BASE = {
    Income: ["Salary", "Freelance"],
    Expense: ["Rent", "Bills", "Subscriptions"],
  };

  const form = document.getElementById("recurringForm");
  const amountInput = document.getElementById("recAmount");
  const typeInput = document.getElementById("recType");
  const freqInput = document.getElementById("recFrequency");
  const categoryInput = document.getElementById("recCategory");
  const categoryList = document.getElementById("recCategoryList");
  const startInput = document.getElementById("recStart");
  const noteInput = document.getElementById("recNote");
  const errorBox = document.getElementById("recError");
  const list = document.getElementById("recurringList");

  const today = () => new Date().toLocaleDateString("en-CA");
  startInput.value = today();

  async function api(path, options = {}) {
    const res = await fetch("/api/recurring" + path, {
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

  function updateSuggestions() {
    const type = typeInput.value;
    const used = txs.filter((t) => t.type === type).map((t) => t.category);
    const names = [...new Set([...BASE[type], ...used])];

    categoryList.innerHTML = "";
    names.forEach((name) => {
      const opt = document.createElement("option");
      opt.value = name;
      categoryList.appendChild(opt);
    });
  }

  // "rent" typed by hand becomes the existing "Rent"
  function tidy(value) {
    const typed = value.trim();
    const known = [...categoryList.options].map((o) => o.value);
    return known.find((n) => n.toLowerCase() === typed.toLowerCase()) || typed;
  }

  function renderList() {
    list.innerHTML = "";

    if (rules.length === 0) {
      list.appendChild(
        el("p", "empty-note", "No recurring transactions yet. Add rent, a salary or a subscription above.")
      );
      return;
    }

    rules.forEach((r) => {
      const isIncome = r.type === "Income";
      const row = el("div", "rule");

      const left = el("div");
      left.appendChild(el("div", "rule-name", r.note ? `${r.category} \u00B7 ${r.note}` : r.category));
      left.appendChild(el("div", "rule-meta", `${r.frequency} \u00B7 next on ${r.next_due}`));

      const side = el("div", "rule-side");
      side.appendChild(
        el("span", "amount " + (isIncome ? "income" : "expense"), (isIncome ? "+ " : "\u2212 ") + money(r.amount))
      );
      const btn = el("button", "btn btn-row", "Remove");
      btn.type = "button";
      btn.dataset.id = r.id;
      side.appendChild(btn);

      row.appendChild(left);
      row.appendChild(side);
      list.appendChild(row);
    });
  }

  async function loadRules() {
    try {
      rules = await api("");
      renderList();
    } catch (err) {
      errorBox.textContent = "Could not load recurring transactions: " + err.message;
    }
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorBox.textContent = "";
    try {
      await api("", {
        method: "POST",
        body: JSON.stringify({
          type: typeInput.value,
          amount: amountInput.value,
          category: tidy(categoryInput.value),
          frequency: freqInput.value,
          start_date: startInput.value,
          note: noteInput.value,
        }),
      });
      form.reset();
      startInput.value = today();
      updateSuggestions();
      await loadRules();
      // the new rule may have created transactions, so tell app.js to reload
      document.dispatchEvent(new Event("transactions-changed"));
    } catch (err) {
      errorBox.textContent = err.message;
    }
  });

  list.addEventListener("click", async (e) => {
    const btn = e.target.closest("button");
    if (!btn) return;
    if (!confirm("Remove this recurring rule? Transactions it already created stay.")) return;
    try {
      await api("/" + btn.dataset.id, { method: "DELETE" });
      await loadRules();
    } catch (err) {
      errorBox.textContent = err.message;
    }
  });

  typeInput.addEventListener("change", () => {
    categoryInput.value = "";
    updateSuggestions();
  });

  return {
    // creates anything that has become due, then refreshes the list
    async run() {
      try {
        await fetch("/api/recurring/run", { method: "POST" });
      } catch {
        // offline or server error: the list below will show the problem
      }
      await loadRules();
    },
    update(list) {
      txs = list;
      updateSuggestions();
    },
  };
})();
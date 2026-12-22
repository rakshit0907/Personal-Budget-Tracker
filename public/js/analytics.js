const Analytics = (() => {
  const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const TOP_N = 5;

  let txs = [];
  let chart = null;

  const yearSel = document.getElementById("insYear");
  const monthSel = document.getElementById("insMonth");
  const topBox = document.getElementById("insTop");

  const pad = (n) => String(n).padStart(2, "0");
  const round2 = (n) => Math.round(n * 100) / 100;

  const money = (n) => Money.format(n);

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text; // textContent, never innerHTML
    return node;
  }

  // dates are "yyyy-mm-dd" strings, so year and month come straight out of the text
  const yearOf = (t) => Number(t.date.slice(0, 4));
  const monthOf = (t) => Number(t.date.slice(5, 7)) - 1; // 0 to 11

  // month 0 of a year follows month 11 of the year before
  function previous(year, month) {
    return month === 0 ? [year - 1, 11] : [year, month - 1];
  }

  function totalsFor(year, month) {
    let income = 0;
    let expense = 0;
    const byCategory = {};
    txs.forEach((t) => {
      if (yearOf(t) !== year || monthOf(t) !== month) return;
      if (t.type === "Income") income += t.amount;
      else {
        expense += t.amount;
        byCategory[t.category] = (byCategory[t.category] || 0) + t.amount;
      }
    });
    return { income: round2(income), expense: round2(expense), byCategory };
  }

  // ---------- pickers ----------
  function buildMonthOptions() {
    LONG.forEach((name, i) => {
      const opt = document.createElement("option");
      opt.value = i;
      opt.textContent = name;
      monthSel.appendChild(opt);
    });
    monthSel.value = new Date().getMonth();
  }

  // every year that has data, plus this one, newest first; keeps the current choice
  function buildYearOptions() {
    const thisYear = new Date().getFullYear();
    const keep = yearSel.value;
    const years = [...new Set([thisYear, ...txs.map(yearOf)])].sort((a, b) => b - a);

    yearSel.innerHTML = "";
    years.forEach((y) => {
      const opt = document.createElement("option");
      opt.value = y;
      opt.textContent = y;
      yearSel.appendChild(opt);
    });
    yearSel.value = years.map(String).includes(keep) ? keep : String(thisYear);
  }

  // spending compared with the month before
  function spendingChange(year, month, expense) {
    const [py, pm] = previous(year, month);
    const before = totalsFor(py, pm).expense;
    if (expense === 0 && before === 0) return { text: "", up: false };
    if (before === 0) return { text: "No spending in " + SHORT[pm], up: false };

    const pct = Math.round(((expense - before) / before) * 100);
    if (pct === 0) return { text: "Same as " + SHORT[pm], up: false };
    return { text: `${pct > 0 ? "\u2191" : "\u2193"} ${Math.abs(pct)}% vs ${SHORT[pm]}`, up: pct > 0 };
  }

  // ---------- month summary ----------
  function renderCards(year, month) {
    const { income, expense } = totalsFor(year, month);
    const saved = round2(income - expense);

    document.getElementById("insIncome").textContent = money(income);
    document.getElementById("insExpense").textContent = money(expense);
    document.getElementById("insSaved").textContent = money(saved);
    document.getElementById("insRate").textContent =
      income > 0 ? Math.round((saved / income) * 100) + "%" : "\u2013";

    const change = spendingChange(year, month, expense);
    const delta = document.getElementById("insDelta");
    delta.className = "delta" + (change.up ? " up" : "");
    delta.textContent = change.text;
  }

  // ---------- top categories ----------
  function renderTop(year, month) {
    const { expense, byCategory } = totalsFor(year, month);
    document.getElementById("insTopTitle").textContent = `Top spending in ${LONG[month]} ${year}`;
    topBox.innerHTML = "";

    const rows = Object.entries(byCategory)
      .map(([name, amount]) => [name, round2(amount)])
      .sort((a, b) => b[1] - a[1]);

    if (rows.length === 0) {
      topBox.appendChild(el("p", "empty-note", `No expenses in ${LONG[month]} ${year}.`));
      return;
    }

    const shown = rows.slice(0, TOP_N);
    const rest = rows.slice(TOP_N);
    if (rest.length) {
      shown.push([`${rest.length} other ${rest.length === 1 ? "category" : "categories"}`, round2(rest.reduce((s, r) => s + r[1], 0))]);
    }

    const biggest = shown[0][1];
    shown.forEach(([name, amount], i) => {
      const item = el("div", "top-item" + (i === 0 ? " first" : ""));

      const head = el("div", "top-head");
      head.appendChild(el("span", "top-name", name));
      const amountBox = el("span", "top-amt", money(amount));
      amountBox.appendChild(el("small", "", Math.round((amount / expense) * 100) + "%"));
      head.appendChild(amountBox);
      item.appendChild(head);

      const bar = el("div", "bar");
      const fill = el("div", "bar-fill");
      fill.style.width = Math.max(2, (amount / biggest) * 100) + "%";
      bar.appendChild(fill);
      item.appendChild(bar);

      topBox.appendChild(item);
    });
  }

  // ---------- chart for the whole year ----------
  function colours(selected, solid, faded) {
    return SHORT.map((_, i) => (i === selected ? solid : faded));
  }

  function renderChart(year, month) {
    if (typeof Chart === "undefined") return; // the chart script did not load

    const income = Array(12).fill(0);
    const expense = Array(12).fill(0);
    txs.forEach((t) => {
      if (yearOf(t) !== year) return;
      if (t.type === "Income") income[monthOf(t)] += t.amount;
      else expense[monthOf(t)] += t.amount;
    });
    const net = income.map((v, i) => round2(v - expense[i]));

    document.getElementById("insYearTitle").textContent = `Each month of ${year}`;

    if (!chart) {
      const compact = new Intl.NumberFormat(undefined, { notation: "compact" });
      chart = new Chart(document.getElementById("insYearChart"), {
        type: "bar",
        data: {
          labels: SHORT,
          datasets: [
            { label: "Income", data: [], backgroundColor: [] },
            { label: "Expenses", data: [], backgroundColor: [] },
            {
              label: "Saved",
              data: [],
              type: "line",
              borderColor: "rgba(242, 244, 241, 0.6)",
              borderDash: [6, 4],
              borderWidth: 2,
              pointRadius: 2,
              tension: 0.25,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          color: "#F2F4F1",
          font: { family: '"IBM Plex Sans", system-ui, sans-serif' },
          onClick: (evt, hits) => {
            if (!hits.length) return;
            monthSel.value = hits[0].index;
            render();
          },
          onHover: (evt, hits) => {
            evt.native.target.style.cursor = hits.length ? "pointer" : "default";
          },
          plugins: {
            legend: { position: "top", labels: { boxWidth: 12 } },
            tooltip: { callbacks: { label: Money.tooltipLabel } },
          },
          scales: {
            x: { grid: { display: false }, ticks: { color: "#F2F4F1" } },
            y: {
              beginAtZero: true,
              grid: { color: "rgba(242, 244, 241, 0.12)" },
              ticks: { color: "#F2F4F1", callback: (v) => compact.format(v) },
            },
          },
        },
      });
    }

    // stored amounts are converted for display; the chart then holds the numbers that are on screen
    chart.data.datasets[0].data = income.map((v) => round2(Money.convert(v)));
    chart.data.datasets[1].data = expense.map((v) => round2(Money.convert(v)));
    chart.data.datasets[2].data = net.map((v) => round2(Money.convert(v)));
    // the chosen month is solid, the others are softer
    chart.data.datasets[0].backgroundColor = colours(month, "#F28C28", "rgba(242, 140, 40, 0.45)");
    chart.data.datasets[1].backgroundColor = colours(month, "#F2F4F1", "rgba(242, 244, 241, 0.4)");
    chart.update();
  }

  function render() {
    const year = Number(yearSel.value);
    const month = Number(monthSel.value);
    renderCards(year, month);
    renderTop(year, month);
    renderChart(year, month);
  }

  // ---------- printable report ----------
  // built on demand, only visible when printing (see the print styles), so "Save as PDF" makes the file
  const reportBtn = document.getElementById("insReport");
  const reportBox = document.getElementById("report");

  function table(headings, rightFrom) {
    const t = el("table", "rep-table");
    const tr = el("tr");
    headings.forEach((h, i) => tr.appendChild(el("th", i >= rightFrom ? "num" : "", h)));
    t.appendChild(el("thead")).appendChild(tr);
    t.appendChild(el("tbody"));
    return t;
  }

  function buildReport(year, month) {
    const { income, expense, byCategory } = totalsFor(year, month);
    const saved = round2(income - expense);
    const who = document.getElementById("accountEmail");
    const made = new Date().toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

    const list = txs
      .filter((t) => yearOf(t) === year && monthOf(t) === month)
      .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);

    reportBox.innerHTML = "";
    reportBox.appendChild(el("p", "rep-brand", "Budget Tracker"));
    reportBox.appendChild(el("h1", "", `${LONG[month]} ${year}`));
    reportBox.appendChild(
      el("p", "rep-meta", [who && who.textContent, `Created ${made}`].filter(Boolean).join(" \u00B7 "))
    );

    const conversion = Money.note();
    if (conversion) reportBox.appendChild(el("p", "rep-note", conversion));

    const cards = el("div", "rep-cards");
    [
      ["Income", money(income)],
      ["Expenses", money(expense)],
      ["Saved", money(saved)],
      ["Savings rate", income > 0 ? Math.round((saved / income) * 100) + "%" : "\u2013"],
    ].forEach(([label, value]) => {
      const card = el("div");
      card.appendChild(el("span", "label", label));
      card.appendChild(el("span", "value", value));
      cards.appendChild(card);
    });
    reportBox.appendChild(cards);

    const change = spendingChange(year, month, expense);
    if (change.text) reportBox.appendChild(el("p", "rep-change", "Spending: " + change.text));

    reportBox.appendChild(el("h2", "", "Spending by category"));
    const rows = Object.entries(byCategory)
      .map(([name, amount]) => [name, round2(amount)])
      .sort((a, b) => b[1] - a[1]);
    if (rows.length === 0) {
      reportBox.appendChild(el("p", "rep-empty", "No expenses this month."));
    } else {
      const t = table(["Category", "Amount", "Share"], 1);
      rows.forEach(([name, amount], i) => {
        const tr = el("tr");
        const nameCell = el("td");
        nameCell.appendChild(el("span", "", name));
        const bar = el("span", "rep-bar" + (i === 0 ? " first" : ""));
        const fill = el("i");
        fill.style.width = Math.max(2, (amount / rows[0][1]) * 100) + "%";
        bar.appendChild(fill);
        nameCell.appendChild(bar);
        tr.appendChild(nameCell);
        tr.appendChild(el("td", "num", money(amount)));
        tr.appendChild(el("td", "num", Math.round((amount / expense) * 100) + "%"));
        t.lastChild.appendChild(tr);
      });
      reportBox.appendChild(t);
    }

    reportBox.appendChild(el("h2", "", `Transactions (${list.length})`));
    if (list.length === 0) {
      reportBox.appendChild(el("p", "rep-empty", "No transactions this month."));
    } else {
      const t = table(["Date", "Category", "Note", "Amount"], 3);
      list.forEach((x) => {
        const tr = el("tr");
        tr.appendChild(el("td", "", x.date));
        tr.appendChild(el("td", "", x.category));
        tr.appendChild(el("td", "", x.note));
        tr.appendChild(el("td", "num", (x.type === "Income" ? "+ " : "\u2212 ") + money(x.amount)));
        t.lastChild.appendChild(tr);
      });
      reportBox.appendChild(t);
    }

    reportBox.appendChild(el("p", "rep-foot", "Created with Personal Budget Tracker."));
  }

  if (reportBtn && reportBox) {
    const normalTitle = document.title;
    reportBtn.addEventListener("click", () => {
      const year = Number(yearSel.value);
      const month = Number(monthSel.value);
      buildReport(year, month);
      document.title = `Report ${year}-${pad(month + 1)} - Personal Budget Tracker`; // becomes the PDF's file name
      window.print();
    });
    window.addEventListener("afterprint", () => {
      reportBox.innerHTML = "";
      document.title = normalTitle;
    });
  }

  yearSel.addEventListener("change", render);
  monthSel.addEventListener("change", render);

  buildMonthOptions();
  buildYearOptions();

  return {
    // app.js calls this whenever the transactions change
    update(list) {
      txs = list;
      buildYearOptions();
      render();
    },
  };
})();
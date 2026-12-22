const Importer = (() => {
  const MAX_BYTES = 1024 * 1024;
  const MAX_ROWS = 1000;
  const PREVIEW_ROWS = 8;
  const PROBLEM_ROWS = 8;

  // header names we recognise (the app's own export uses Date, Type, Category, Amount, Note)
  const ALIASES = {
    date: ["date", "transaction date", "txn date", "posted"],
    type: ["type", "kind"],
    category: ["category"],
    amount: ["amount", "amt", "value"],
    note: ["note", "notes", "description", "memo", "narration", "details"],
  };
  const INCOME_WORDS = ["income", "in", "credit", "cr"];
  const EXPENSE_WORDS = ["expense", "out", "debit", "dr"];

  const openBtn = document.getElementById("importBtn");
  const fileInput = document.getElementById("importFile");
  const dialog = document.getElementById("importDialog");
  const summary = document.getElementById("importSummary");
  const problemsBox = document.getElementById("importProblems");
  const previewBox = document.getElementById("importPreview");
  const errorBox = document.getElementById("importError");
  const confirmBtn = document.getElementById("importConfirm");
  const cancelBtn = document.getElementById("importCancel");

  let ready = []; // rows that will be sent

  const pad = (n) => String(n).padStart(2, "0");

  const money = (n) => Money.formatEntry(n); // amounts in the file are read as your own currency, never converted

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text; // textContent, never innerHTML
    return node;
  }

  // ---------- reading the file ----------
  // handles quotes, commas and line breaks inside quotes, "" for a quote, CRLF, a BOM and ; as separator
  function parseCsv(text) {
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);

    const firstLine = text.split(/\r?\n/, 1)[0];
    const commas = (firstLine.match(/,/g) || []).length;
    const semicolons = (firstLine.match(/;/g) || []).length;
    const delimiter = semicolons > commas ? ";" : ",";

    const rows = [];
    let row = [];
    let cell = "";
    let quoted = false;

    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"') {
          if (text[i + 1] === '"') {
            cell += '"';
            i++;
          } else {
            quoted = false;
          }
        } else {
          cell += c;
        }
      } else if (c === '"' && cell === "") {
        quoted = true;
      } else if (c === delimiter) {
        row.push(cell);
        cell = "";
      } else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(cell);
        rows.push(row);
        row = [];
        cell = "";
      } else {
        cell += c;
      }
    }
    if (cell !== "" || row.length) {
      row.push(cell);
      rows.push(row);
    }
    return { rows: rows.filter((r) => r.some((c) => c.trim() !== "")), unclosedQuote: quoted };
  }

  function findColumns(header) {
    const cols = {};
    header.forEach((h, i) => {
      const name = h.trim().toLowerCase();
      for (const [field, names] of Object.entries(ALIASES)) {
        if (names.includes(name) && cols[field] === undefined) cols[field] = i;
      }
    });
    return cols;
  }

  // ---------- one cell at a time ----------
  // 2026-12-31 or day first: 31/12/2026, 31-12-2026, 31.12.2026
  function parseDate(raw) {
    const s = raw.trim();
    let y, m, d, match;
    if ((match = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) {
      [y, m, d] = [match[1], match[2], match[3]];
    } else if ((match = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/))) {
      [d, m, y] = [match[1], match[2], match[3]];
    } else {
      return null;
    }
    y = Number(y);
    m = Number(m);
    d = Number(d);
    const t = new Date(Date.UTC(y, m - 1, d));
    const real = t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
    if (!real || y < 1990 || y > 2100) return null;
    return `${y}-${pad(m)}-${pad(d)}`;
  }

  // 1234.50, 1,234.50, 1,23,456.00 (Indian grouping), with a currency sign, -500 or (500)
  function parseAmount(raw) {
    let s = raw.trim().replace(/[\s\u20B9$\u20AC\u00A3]/g, "");
    let negative = false;
    if (/^\(.*\)$/.test(s)) {
      negative = true;
      s = s.slice(1, -1);
    }
    if (s.startsWith("-")) {
      negative = true;
      s = s.slice(1);
    }
    const plain = /^\d+(\.\d+)?$/.test(s);
    const western = /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s);
    const indian = /^\d{1,2}(,\d{2})+,\d{3}(\.\d+)?$/.test(s);
    if (!plain && !western && !indian) return { error: "amount is not a number" };

    s = s.replace(/,/g, "");
    if (/\.\d{3,}$/.test(s)) return { error: "amount has more than 2 decimal places" };
    const value = Number(s);
    if (!(value > 0)) return { error: "amount must be more than zero" };
    if (value > 1e12) return { error: "amount is too large" };
    return { value, negative };
  }

  // our own export puts ' in front of cells that start with = + - @ so Excel does not run them
  const unguard = (s) => (/^'[=+\-@]/.test(s) ? s.slice(1) : s);

  function readRow(cells, cols, hasType) {
    const get = (field) => (cols[field] === undefined ? "" : (cells[cols[field]] ?? ""));
    const problems = [];

    const date = parseDate(get("date"));
    if (!date) problems.push("date is not valid (use 2026-12-31 or 31/12/2026)");

    const amount = parseAmount(get("amount"));
    if (amount.error) problems.push(amount.error);

    let type = null;
    if (hasType) {
      const word = get("type").trim().toLowerCase();
      if (INCOME_WORDS.includes(word)) type = "Income";
      else if (EXPENSE_WORDS.includes(word)) type = "Expense";
      else problems.push("type must be Income or Expense");
      if (type === "Income" && amount.negative) problems.push("amount is negative but the type is Income");
    } else if (!amount.error) {
      type = amount.negative ? "Expense" : "Income"; // no Type column: the sign decides
    }

    const category = unguard(get("category").trim()) || "Other";
    if (category.length > 50) problems.push("category is longer than 50 characters");

    const note = unguard(get("note").trim());
    if (note.length > 200) problems.push("note is longer than 200 characters");

    if (problems.length) return { problems };
    return { data: { type, amount: amount.value, category, date, note } };
  }

  // ---------- comparing with what you already have ----------
  const keyOf = (t) =>
    [t.date, t.type, t.category.toLowerCase(), t.amount.toFixed(2), t.note].join("|");

  function analyse(text, existing) {
    const parsed = parseCsv(text);
    if (parsed.unclosedQuote) {
      return { fatal: "A quote in this file is never closed, so it looks damaged. Open it in a spreadsheet and save it again as CSV." };
    }
    if (parsed.rows.length === 0) return { fatal: "This file is empty." };

    const header = parsed.rows[0];
    const cols = findColumns(header);
    if (cols.date === undefined || cols.amount === undefined) {
      const found = header.map((h) => h.trim()).filter(Boolean).slice(0, 8).join(", ") || "none";
      return { fatal: `Could not find a Date column and an Amount column. Columns found: ${found}.` };
    }
    if (parsed.rows.length === 1) return { fatal: "This file has a header row but no transactions." };

    // reuse the spelling you already use, so "food" lands in "Food"
    const spelling = new Map();
    existing.forEach((t) => {
      if (!spelling.has(t.category.toLowerCase())) spelling.set(t.category.toLowerCase(), t.category);
    });

    const left = new Map();
    existing.forEach((t) => left.set(keyOf(t), (left.get(keyOf(t)) || 0) + 1));

    const result = { fresh: [], duplicates: 0, problems: [], total: parsed.rows.length - 1 };

    parsed.rows.slice(1).forEach((cells, i) => {
      const rowNumber = i + 2; // as a spreadsheet shows it, with the header as row 1
      const row = readRow(cells, cols, cols.type !== undefined);
      if (row.problems) {
        result.problems.push({ rowNumber, text: row.problems.join("; ") });
        return;
      }
      row.data.category = spelling.get(row.data.category.toLowerCase()) || row.data.category;

      // each existing transaction can cancel out one identical row from the file
      const key = keyOf(row.data);
      if ((left.get(key) || 0) > 0) {
        left.set(key, left.get(key) - 1);
        result.duplicates++;
      } else {
        result.fresh.push(row.data);
      }
    });
    return result;
  }

  // ---------- the dialog ----------
  function setSummary(lines) {
    summary.innerHTML = "";
    lines.forEach((line) => summary.appendChild(el("p", line.className || "", line.text)));
  }

  function show(result) {
    errorBox.textContent = "";
    problemsBox.innerHTML = "";
    previewBox.innerHTML = "";
    ready = [];

    if (result.fatal) {
      setSummary([{ text: result.fatal }]);
      confirmBtn.disabled = true;
      confirmBtn.textContent = "Import";
      return;
    }

    const lines = [{ text: `${result.total} ${result.total === 1 ? "row" : "rows"} found in the file.`, className: "lead" }];
    lines.push({ text: `${result.fresh.length} ready to import.` });
    if (result.duplicates) lines.push({ text: `${result.duplicates} already in your data, skipped.` });
    if (result.problems.length) lines.push({ text: `${result.problems.length} with problems, skipped.`, className: "warn" });
    const st = Money.state();
    if (st.converting || st.fallback) lines.push({ text: `Amounts in the file are read as ${st.entry}.` });
    if (result.fresh.length > MAX_ROWS) {
      lines.push({ text: `That is more than ${MAX_ROWS}. Split the file and import it in parts.`, className: "warn" });
    }
    setSummary(lines);

    if (result.problems.length) {
      const list = el("ul", "import-problem-list");
      result.problems.slice(0, PROBLEM_ROWS).forEach((p) => list.appendChild(el("li", "", `Row ${p.rowNumber}: ${p.text}`)));
      if (result.problems.length > PROBLEM_ROWS) {
        list.appendChild(el("li", "", `and ${result.problems.length - PROBLEM_ROWS} more`));
      }
      problemsBox.appendChild(list);
    }

    if (result.fresh.length) {
      const table = el("table", "table import-table");
      const head = el("tr");
      ["Date", "Category", "Note", "Amount"].forEach((h, i) => head.appendChild(el("th", i === 3 ? "text-end" : "", h)));
      table.appendChild(el("thead")).appendChild(head);

      const body = el("tbody");
      result.fresh.slice(0, PREVIEW_ROWS).forEach((t) => {
        const tr = el("tr");
        tr.appendChild(el("td", "", t.date));
        tr.appendChild(el("td", "", t.category));
        tr.appendChild(el("td", "note-cell", t.note));
        tr.appendChild(el("td", "amount " + (t.type === "Income" ? "income" : "expense"), (t.type === "Income" ? "+ " : "\u2212 ") + money(t.amount)));
        body.appendChild(tr);
      });
      table.appendChild(body);
      previewBox.appendChild(table);
      if (result.fresh.length > PREVIEW_ROWS) {
        previewBox.appendChild(el("p", "import-more", `and ${result.fresh.length - PREVIEW_ROWS} more`));
      }
    }

    const canImport = result.fresh.length > 0 && result.fresh.length <= MAX_ROWS;
    ready = canImport ? result.fresh : [];
    confirmBtn.disabled = !canImport;
    confirmBtn.textContent = canImport
      ? `Import ${result.fresh.length} ${result.fresh.length === 1 ? "transaction" : "transactions"}`
      : "Nothing to import";
  }

  async function onFile() {
    const file = fileInput.files[0];
    if (!file) return;

    let result;
    if (file.size > MAX_BYTES) {
      result = { fatal: "This file is larger than 1 MB. Split it into smaller files." };
    } else {
      try {
        const text = await file.text();
        let existing = [];
        try {
          const res = await fetch("/api/transactions");
          if (res.ok) existing = await res.json();
        } catch {
          // without the list we just cannot flag duplicates
        }
        result = analyse(text, existing);
      } catch {
        result = { fatal: "Could not read this file." };
      }
    }

    show(result);
    if (!dialog.open) dialog.showModal();
  }

  async function doImport() {
    if (ready.length === 0) return;
    confirmBtn.disabled = true;
    errorBox.textContent = "";

    try {
      const res = await fetch("/api/transactions/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: ready }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.errors ? data.errors.join(", ") : data.error || "Import failed");

      dialog.close();
      if (typeof Toast !== "undefined") {
        Toast.show(`Imported ${data.imported} ${data.imported === 1 ? "transaction" : "transactions"}`);
      }
      document.dispatchEvent(new Event("transactions-changed")); // app.js reloads the table
    } catch (err) {
      errorBox.textContent = err instanceof TypeError ? "Could not reach the server" : err.message;
      confirmBtn.disabled = false;
    }
  }

  openBtn.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", onFile);
  confirmBtn.addEventListener("click", doImport);
  cancelBtn.addEventListener("click", () => dialog.close());
  // picking the same file again later has to fire "change" again
  dialog.addEventListener("close", () => {
    fileInput.value = "";
    ready = [];
  });

  return { parseCsv, parseDate, parseAmount }; // exposed for the tests
})();
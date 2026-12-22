// One place that turns a number into money text, so every screen agrees.
//
// Two settings, both saved on the account and delivered by /settings.js before anything is drawn:
//   base    = the currency the numbers you type in are in ("" = not set)
//   display = the currency you want to see ("" = plain numbers)
// When they differ and exchange rates are available, every amount on screen is converted.
// The numbers stored in the database never change; only what is shown does.
const Money = (() => {
  const CURRENCIES = [
    ["", "None"],
    ["INR", "\u20B9 INR"],
    ["USD", "$ USD"],
    ["EUR", "\u20AC EUR"],
    ["GBP", "\u00A3 GBP"],
    ["JPY", "\u00A5 JPY"],
    ["AED", "AED"],
    ["CAD", "$ CAD"],
    ["AUD", "$ AUD"],
    ["SGD", "$ SGD"],
    ["CHF", "CHF"],
  ];
  const codes = CURRENCIES.map((c) => c[0]);
  const labelOf = (code) => (CURRENCIES.find((c) => c[0] === code) || [code, code])[1];

  // India groups digits as 1,23,456.00; everything else follows the browser's language
  const LOCALE = { INR: "en-IN" };

  const settings = window.APP_SETTINGS || {};
  const clean = (c) => (codes.includes(c) ? c : "");
  const base = clean(settings.baseCurrency);
  const display = clean(settings.displayCurrency);
  // the rates that came with the page; the dialog may replace them with fresher ones
  let rateData = settings.rates && settings.rates.values ? settings.rates : null;

  // rates are all "per 1 USD", so any pair goes through that
  const usable = (v) => typeof v === "number" && Number.isFinite(v) && v > 0;
  function pairRate(from, to) {
    const table = rateData && rateData.values;
    if (!table || !usable(table[from]) || !usable(table[to])) return null;
    return table[to] / table[from];
  }

  const wantsConversion = Boolean(base && display && base !== display);
  const rate = wantsConversion ? pairRate(base, display) : null;
  const converting = rate !== null;
  // a conversion was asked for but there are no rates: show the amounts as they are, in their own
  // currency, rather than put the wrong symbol on them
  const fallback = wantsConversion && !converting;

  const shown = fallback ? base : display; // the currency the numbers on screen are written in
  const entry = base || display; // the currency of the numbers stored and typed in

  // ---------- formatting ----------
  const formatters = {};
  function write(code, value) {
    if (!code) {
      return value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    if (!formatters[code]) {
      formatters[code] = new Intl.NumberFormat(LOCALE[code], { style: "currency", currency: code });
    }
    return formatters[code].format(value);
  }

  const num = (n) => Number(n) || 0;
  const convert = (n) => (converting ? num(n) * rate : num(n)); // a stored amount -> the amount to show
  const format = (n) => write(shown, convert(n)); // a stored amount -> text
  const formatShown = (n) => write(shown, num(n)); // an amount that is already converted -> text
  const formatEntry = (n) => write(entry, num(n)); // a stored or typed amount, never converted -> text

  // for Chart.js tooltips on charts whose data was already passed through convert()
  function tooltipLabel(ctx) {
    const value = typeof ctx.parsed === "number" ? ctx.parsed : ctx.parsed.y;
    const name = ctx.dataset.label || ctx.label || "";
    return (name ? name + ": " : "") + formatShown(value);
  }

  // ---------- describing what is going on ----------
  const prettyDate = (iso) => {
    const d = new Date(iso + "T00:00:00Z");
    return isNaN(d) ? iso : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  };
  const rateText = (r, from, to) => `1 ${from} = ${r.toLocaleString(undefined, { maximumSignificantDigits: 6 })} ${to}`;

  function note() {
    if (converting) {
      return `Converted from ${base} to ${display} at ${rateText(rate, base, display)} (rates from ${prettyDate(settings.rates.asOf)}).`;
    }
    if (fallback) return `Exchange rates are not available right now, so amounts are shown in ${base}.`;
    return "";
  }

  function state() {
    return { base, display, entry, shown, converting, fallback, rate, asOf: settings.rates ? settings.rates.asOf : null, old: Boolean(settings.rates && settings.rates.old) };
  }

  // ---------- the page: a note, placeholders, and the settings button ----------
  const account = document.querySelector(".account");
  if (account && (converting || fallback)) {
    const p = document.createElement("p");
    p.id = "fxNote";
    p.className = "fx-note";
    p.appendChild(document.createTextNode(note() + ` Amounts you enter are in ${entry}.`));
    if (converting && settings.rates.old) {
      p.appendChild(document.createTextNode(" These rates could not be refreshed recently."));
    }
    if (converting) {
      // the provider's terms ask for this link wherever its rates are shown
      p.appendChild(document.createTextNode(" "));
      const a = document.createElement("a");
      a.href = "https://www.exchangerate-api.com";
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = "Rates By Exchange Rate API";
      p.appendChild(a);
    }
    account.insertAdjacentElement("afterend", p);
  }

  if (converting || fallback) {
    [["amount", "Amount"], ["budgetLimit", "Monthly limit"], ["recAmount", "Amount"]].forEach(([id, text]) => {
      const input = document.getElementById(id);
      if (input) input.placeholder = `${text} (${entry})`;
    });
  }

  // ---------- the settings dialog ----------
  let dialog = null;
  let baseSelect, showSelect, preview, errorBox;
  let loadingRates = false;

  function fill(select, firstLabel) {
    CURRENCIES.forEach(([code, label]) => {
      const opt = document.createElement("option");
      opt.value = code;
      opt.textContent = code === "" ? firstLabel : label;
      select.appendChild(opt);
    });
  }

  function field(labelText, select, hint) {
    const wrap = document.createElement("div");
    wrap.className = "currency-field";
    const label = document.createElement("label");
    label.textContent = labelText;
    label.htmlFor = select.id;
    wrap.append(label, select);
    if (hint) {
      const small = document.createElement("p");
      small.className = "currency-hint";
      small.textContent = hint;
      wrap.appendChild(small);
    }
    return wrap;
  }

  function updatePreview() {
    const b = baseSelect.value;
    const d = showSelect.value;
    if (!d) {
      preview.textContent = "Amounts are shown as plain numbers.";
    } else if (!b || b === d) {
      preview.textContent = `Amounts are shown with the ${labelOf(d)} symbol. Nothing is converted.`;
    } else {
      const r = pairRate(b, d);
      if (r !== null) {
        preview.textContent = `${write(b, 1000)} \u2192 ${write(d, 1000 * r)}   (${rateText(r, b, d)}, rates from ${prettyDate(rateData.asOf)})`;
      } else if (loadingRates) {
        preview.textContent = "Checking exchange rates\u2026";
      } else {
        preview.textContent = `Exchange rates are not available right now, so amounts would be shown in ${b}.`;
      }
    }
  }

  function build() {
    dialog = document.createElement("dialog");
    dialog.className = "import-dialog currency-dialog";
    dialog.setAttribute("aria-labelledby", "currencyTitle");

    const form = document.createElement("form");
    form.method = "dialog";
    form.className = "import-body";

    const title = document.createElement("h2");
    title.id = "currencyTitle";
    title.textContent = "Currency";

    baseSelect = document.createElement("select");
    baseSelect.id = "currencyBase";
    baseSelect.className = "form-select";
    fill(baseSelect, "Not set");

    showSelect = document.createElement("select");
    showSelect.id = "currencyShow";
    showSelect.className = "form-select";
    fill(showSelect, "None (plain numbers)");

    preview = document.createElement("p");
    preview.className = "currency-preview";
    preview.setAttribute("aria-live", "polite");

    errorBox = document.createElement("div");
    errorBox.className = "form-error";

    const actions = document.createElement("div");
    actions.className = "import-actions";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "btn btn-row";
    cancel.textContent = "Cancel";
    cancel.addEventListener("click", () => dialog.close());
    const save = document.createElement("button");
    save.type = "submit";
    save.className = "btn btn-add";
    save.textContent = "Save";
    actions.append(cancel, save);

    form.append(
      title,
      field("My amounts are entered in", baseSelect, "This only says which currency your numbers are in. It does not change them."),
      field("Show amounts in", showSelect),
      preview,
      errorBox,
      actions
    );
    dialog.appendChild(form);
    document.body.appendChild(dialog);

    baseSelect.addEventListener("change", updatePreview);
    showSelect.addEventListener("change", updatePreview);

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      errorBox.textContent = "";
      if (baseSelect.value === base && showSelect.value === display) return dialog.close();

      save.disabled = true;
      try {
        const res = await fetch("/api/settings", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ baseCurrency: baseSelect.value, displayCurrency: showSelect.value }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Could not save");
        try {
          sessionStorage.setItem("pendingToast", "Currency settings saved");
        } catch {
          // the message is only a nicety
        }
        location.reload(); // everything on the page redraws with the new settings
      } catch (err) {
        errorBox.textContent = err instanceof TypeError ? "Could not reach the server" : err.message;
        save.disabled = false;
      }
    });
  }

  function openDialog() {
    if (!dialog) build();
    baseSelect.value = base;
    showSelect.value = display;
    errorBox.textContent = "";
    dialog.querySelector("button[type=submit]").disabled = false;

    // the page had no rates (nobody needed them yet): ask the server now, so the preview can be right
    if (!rateData && !loadingRates) {
      loadingRates = true;
      fetch("/api/rates")
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data && data.rates && data.rates.values) rateData = data.rates;
        })
        .catch(() => {})
        .finally(() => {
          loadingRates = false;
          if (dialog.open) updatePreview();
        });
    }

    updatePreview();
    dialog.showModal();
  }

  const button = document.getElementById("currencyBtn");
  if (button) {
    // shows the pair you asked for, even when the rates are missing (the note explains that)
    button.textContent = wantsConversion ? `${base} \u2192 ${display}` : display ? labelOf(display) : "Currency";
    button.title = "Currency settings";
    button.addEventListener("click", openDialog);
  }

  return { format, formatShown, formatEntry, convert, tooltipLabel, note, state, list: CURRENCIES };
})();
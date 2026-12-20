// One place that turns a number into money text, so every screen agrees.
// The choice is kept in this browser (localStorage); "" means no symbol.
const Money = (() => {
  const KEY = "currency";
  const PENDING_TOAST = "pendingToast";

  const CURRENCIES = [
    ["", "No symbol"],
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

  // India groups digits as 1,23,456.00; everything else follows the browser's language
  const LOCALE = { INR: "en-IN" };

  let memory = ""; // used only if the browser blocks localStorage

  function current() {
    let code = memory;
    try {
      code = localStorage.getItem(KEY) || "";
    } catch {
      // blocked storage: fall back to the value kept in memory
    }
    return codes.includes(code) ? code : "";
  }

  const formatters = {};
  function formatterFor(code) {
    if (!formatters[code]) {
      formatters[code] = new Intl.NumberFormat(LOCALE[code], { style: "currency", currency: code });
    }
    return formatters[code];
  }

  function format(n) {
    const value = Number(n) || 0;
    const code = current();
    if (!code) {
      return value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    return formatterFor(code).format(value);
  }

  // saves the choice and reloads, so every part of the page redraws with the new symbol
  function set(code) {
    if (!codes.includes(code) || code === current()) return;
    memory = code;
    try {
      if (code) localStorage.setItem(KEY, code);
      else localStorage.removeItem(KEY);
    } catch {
      // keep it in memory only
    }
    const label = CURRENCIES.find((c) => c[0] === code)[1];
    try {
      sessionStorage.setItem(PENDING_TOAST, code ? `Currency set to ${label}` : "Currency symbol turned off");
    } catch {
      // the message is only a nicety
    }
    location.reload();
  }

  // the picker in the account bar, if the page has one
  const select = document.getElementById("currencySelect");
  if (select) {
    CURRENCIES.forEach(([code, label]) => {
      const opt = document.createElement("option");
      opt.value = code;
      opt.textContent = label;
      select.appendChild(opt);
    });
    select.value = current();
    select.addEventListener("change", () => set(select.value));
  }

  return { format, current, set, list: CURRENCIES };
})();
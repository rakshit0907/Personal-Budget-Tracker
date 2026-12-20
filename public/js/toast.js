// Small messages at the bottom of the screen, and a styled "are you sure?" box
// that replaces the browser's confirm() popup.
const Toast = (() => {
  const MAX_VISIBLE = 3;
  const NORMAL_MS = 3500;
  const ERROR_MS = 6000;

  const region = document.createElement("div");
  region.className = "snacks"; // not "toast": Bootstrap hides its own .toast
  region.setAttribute("role", "status");
  region.setAttribute("aria-live", "polite");
  document.body.appendChild(region);

  function remove(toast) {
    clearTimeout(toast._timer);
    toast.remove();
  }

  function show(message, options = {}) {
    while (region.children.length >= MAX_VISIBLE) remove(region.firstChild);

    const toast = document.createElement("div");
    toast.className = "snack" + (options.type === "error" ? " error" : "");
    toast.textContent = message; // textContent, never innerHTML

    const ms = options.duration || (options.type === "error" ? ERROR_MS : NORMAL_MS);
    const start = () => (toast._timer = setTimeout(() => remove(toast), ms));
    start();

    // hovering keeps it on screen, clicking dismisses it
    toast.addEventListener("mouseenter", () => clearTimeout(toast._timer));
    toast.addEventListener("mouseleave", start);
    toast.addEventListener("click", () => remove(toast));

    region.appendChild(toast);
    return toast;
  }

  // ---------- "are you sure?" ----------
  let dialog = null;

  function buildDialog() {
    dialog = document.createElement("dialog");
    dialog.className = "import-dialog confirm-dialog";
    dialog.setAttribute("aria-labelledby", "confirmText");

    const form = document.createElement("form");
    form.method = "dialog";
    form.className = "import-body";

    const text = document.createElement("p");
    text.id = "confirmText";
    text.className = "confirm-text";

    const actions = document.createElement("div");
    actions.className = "import-actions";

    const cancel = document.createElement("button");
    cancel.value = "no";
    cancel.className = "btn btn-row";
    cancel.textContent = "Cancel";
    cancel.autofocus = true; // the safe choice is the one Enter picks

    const yes = document.createElement("button");
    yes.value = "yes";
    yes.className = "btn btn-add";

    actions.append(cancel, yes);
    form.append(text, actions);
    dialog.appendChild(form);
    document.body.appendChild(dialog);
  }

  // resolves true only if the person clicks the confirm button; Cancel and Escape give false
  function confirm(message, confirmLabel = "Delete") {
    if (!dialog) buildDialog();
    if (dialog.open) return Promise.resolve(false);

    dialog.querySelector(".confirm-text").textContent = message;
    dialog.querySelector("button[value=yes]").textContent = confirmLabel;
    dialog.returnValue = "";

    return new Promise((resolve) => {
      dialog.addEventListener("close", () => resolve(dialog.returnValue === "yes"), { once: true });
      dialog.showModal();
    });
  }

  // ---------- feedback for saves ----------
  // watches the app's own requests and says what happened, so each screen does not have to
  const MESSAGES = [
    ["POST", /^\/api\/transactions$/, "Transaction added"],
    ["PUT", /^\/api\/transactions\/\d+$/, "Changes saved"],
    ["DELETE", /^\/api\/transactions\/\d+$/, "Transaction deleted"],
    ["POST", /^\/api\/budgets$/, "Budget saved"],
    ["DELETE", /^\/api\/budgets\/\d+$/, "Budget removed"],
    ["POST", /^\/api\/recurring$/, "Recurring transaction added"],
    ["DELETE", /^\/api\/recurring\/\d+$/, "Recurring transaction removed"],
  ];

  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const res = await realFetch(input, init);
    if (res.ok) {
      const request = typeof input === "string" ? null : input;
      const method = ((init && init.method) || (request && request.method) || "GET").toUpperCase();
      const path = new URL(request ? request.url : input, location.href).pathname;
      const hit = MESSAGES.find(([m, pattern]) => m === method && pattern.test(path));
      if (hit) show(hit[2]);
    }
    return res;
  };

  // a message that was waiting for the page to reload (see currency.js)
  try {
    const waiting = sessionStorage.getItem("pendingToast");
    if (waiting) {
      sessionStorage.removeItem("pendingToast");
      show(waiting);
    }
  } catch {
    // no storage, no message
  }

  return { show, confirm };
})();
(() => {
  const TIPS = [
    ["Pay yourself first", "Move savings out the day money arrives."],
    ["Track for 30 days", "Log every expense for a month to see where it goes."],
    ["Budget by category", "Give food, rent and fun a monthly limit each."],
    ["Review every week", "Five minutes on a Sunday beats a surprise at month end."],
  ];

  const form = document.getElementById("authForm");
  const emailInput = document.getElementById("email");
  const passwordInput = document.getElementById("password");
  const showBtn = document.getElementById("showPassword");
  const hint = document.getElementById("passwordHint");
  const submitBtn = document.getElementById("authSubmit");
  const errorBox = document.getElementById("authError");
  const switchBtn = document.getElementById("switchBtn");
  const switchText = document.getElementById("switchText");
  const topSwitch = document.getElementById("topSwitch");

  let mode = "login";
  let tip = 0;

  function setMode(next) {
    mode = next;
    const registering = mode === "register";

    document.getElementById("authTitle").textContent = registering ? "Start your budget" : "Welcome back";
    document.getElementById("authLead").textContent = registering
      ? "Your data stays private to your account."
      : "Log in to see your budget.";
    submitBtn.textContent = registering ? "Create account" : "Log in";
    passwordInput.autocomplete = registering ? "new-password" : "current-password";
    hint.hidden = !registering;
    switchText.textContent = registering ? "Already have an account?" : "Don\u2019t have an account?";
    switchBtn.textContent = registering ? "Log in" : "Sign up";
    topSwitch.textContent = registering ? "Log in" : "Create account";
    document.title = (registering ? "Create account" : "Log in") + " - Personal Budget Tracker";
    errorBox.textContent = "";
  }

  const toggleMode = () => setMode(mode === "login" ? "register" : "login");
  switchBtn.addEventListener("click", toggleMode);
  topSwitch.addEventListener("click", toggleMode);

  showBtn.addEventListener("click", () => {
    const show = passwordInput.type === "password";
    passwordInput.type = show ? "text" : "password";
    showBtn.textContent = show ? "Hide" : "Show";
    showBtn.setAttribute("aria-pressed", String(show));
  });

  function showTip(i) {
    tip = (i + TIPS.length) % TIPS.length;
    document.getElementById("tipTitle").textContent = TIPS[tip][0];
    document.getElementById("tipBody").textContent = TIPS[tip][1];
  }
  document.getElementById("tipPrev").addEventListener("click", () => showTip(tip - 1));
  document.getElementById("tipNext").addEventListener("click", () => showTip(tip + 1));

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorBox.textContent = "";
    submitBtn.disabled = true;

    try {
      const res = await fetch("/api/auth/" + (mode === "register" ? "register" : "login"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: emailInput.value, password: passwordInput.value }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.errors ? data.errors.join(", ") : data.error || "Something went wrong");
      }
      location.replace("/");
    } catch (err) {
      const message = err instanceof TypeError ? "Could not reach the server" : err.message;
      errorBox.textContent = message.charAt(0).toUpperCase() + message.slice(1);
      submitBtn.disabled = false;
    }
  });

  // already logged in? go straight to the budget
  fetch("/api/auth/me")
    .then((res) => {
      if (res.ok) location.replace("/");
    })
    .catch(() => {});
})();
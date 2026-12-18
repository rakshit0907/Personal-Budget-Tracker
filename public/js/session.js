(() => {
  const html = document.documentElement;
  const emailBox = document.getElementById("accountEmail");
  const logoutBtn = document.getElementById("logoutBtn");

  const realFetch = window.fetch.bind(window);
  const toLogin = () => location.replace("/login.html");

  // if any data request comes back 401, the session has ended
  window.fetch = async (input, init) => {
    const res = await realFetch(input, init);
    const url = typeof input === "string" ? input : input.url;
    if (res.status === 401 && url.startsWith("/api/") && !url.startsWith("/api/auth/")) {
      toLogin();
    }
    return res;
  };

  async function checkSession() {
    try {
      const res = await realFetch("/api/auth/me");
      if (res.status === 401) return toLogin();
      if (!res.ok) throw new Error("unexpected status " + res.status);
      const user = await res.json();
      emailBox.textContent = user.email;
      html.classList.remove("auth-pending");
    } catch {
      // server unreachable: show the page so its own error messages can appear
      html.classList.remove("auth-pending");
    }
  }

  logoutBtn.addEventListener("click", async () => {
    try {
      await realFetch("/api/auth/logout", { method: "POST" });
    } catch {
      // even if this fails, leave the page
    }
    toLogin();
  });

  // the Back button can bring back a cached copy of the page after logging out
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) checkSession();
  });

  checkSession();
})();
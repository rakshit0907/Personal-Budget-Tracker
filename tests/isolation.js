// run with the server already started:  node tests/isolation.js
// (set PORT first if your server is not on 3000)
const BASE = `http://localhost:${process.env.PORT || 3000}/api`;
const stamp = Date.now();
let passed = 0, failed = 0;

function ok(name, cond, extra = "") {
  if (cond) { passed++; console.log("  pass  " + name); }
  else { failed++; console.log("  FAIL  " + name + (extra ? "  -> " + extra : "")); }
}

class Client {
  constructor() { this.cookie = ""; }
  async call(method, path, body) {
    const res = await fetch(BASE + path, {
      method,
      headers: { "Content-Type": "application/json", ...(this.cookie ? { Cookie: this.cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get("set-cookie");
    if (set && set.startsWith("sid=") && !/sid=;/.test(set)) this.cookie = set.split(";")[0];
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  }
}

const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString("en-CA"); };

(async () => {
  const anon = new Client(), A = new Client(), B = new Client();

  console.log("\nnot logged in");
  for (const p of ["/transactions", "/budgets", "/recurring"]) {
    ok("GET " + p + " is 401", (await anon.call("GET", p)).status === 401);
  }
  ok("POST /recurring/run is 401", (await anon.call("POST", "/recurring/run")).status === 401);

  await A.call("POST", "/auth/register", { email: `alice${stamp}@example.com`, password: "alice password 1" });
  await B.call("POST", "/auth/register", { email: `bob${stamp}@example.com`, password: "bob password 22" });

  console.log("\nAlice creates data");
  const tx = (await A.call("POST", "/transactions", { type: "Expense", amount: 250, category: "Food", date: daysAgo(1), note: "alice lunch" })).body;
  ok("transaction created", tx && tx.id > 0);
  ok("response has no user_id", tx && !("user_id" in tx));
  const bud = (await A.call("POST", "/budgets", { category: "Food", monthly_limit: 1000 })).body;
  ok("budget created", bud && bud.id > 0);
  const rec = (await A.call("POST", "/recurring", { type: "Expense", amount: 15000, category: "Rent", frequency: "Monthly", start_date: daysAgo(40) })).body;
  ok("recurring rule created", rec && rec.id > 0);
  const aList = (await A.call("GET", "/transactions")).body;
  ok("recurring rule generated transactions for Alice", aList.length >= 2, "count " + aList.length);
  const aCount = aList.length;

  console.log("\nBob sees nothing of Alice's");
  ok("Bob's transactions empty", (await B.call("GET", "/transactions")).body.length === 0);
  ok("Bob's budgets empty", (await B.call("GET", "/budgets")).body.length === 0);
  ok("Bob's recurring empty", (await B.call("GET", "/recurring")).body.length === 0);

  console.log("\nBob guesses Alice's ids");
  ok("PUT her transaction -> 404", (await B.call("PUT", "/transactions/" + tx.id, { type: "Expense", amount: 1, category: "Hacked", date: daysAgo(0), note: "x" })).status === 404);
  ok("DELETE her transaction -> 404", (await B.call("DELETE", "/transactions/" + tx.id)).status === 404);
  ok("DELETE her budget -> 404", (await B.call("DELETE", "/budgets/" + bud.id)).status === 404);
  ok("DELETE her recurring rule -> 404", (await B.call("DELETE", "/recurring/" + rec.id)).status === 404);
  const still = (await A.call("GET", "/transactions")).body.find((t) => t.id === tx.id);
  ok("her transaction is untouched", still && still.category === "Food" && still.amount === 250);
  ok("her budget still exists", (await A.call("GET", "/budgets")).body.length === 1);
  ok("her rule still exists", (await A.call("GET", "/recurring")).body.length === 1);

  console.log("\nBob tries to spoof the owner");
  const spoof = (await B.call("POST", "/transactions", { user_id: 1, type: "Income", amount: 99, category: "Gift", date: daysAgo(0), note: "spoof" })).body;
  ok("created, but under Bob", (await B.call("GET", "/transactions")).body.some((t) => t.id === spoof.id));
  ok("Alice does not see it", !(await A.call("GET", "/transactions")).body.some((t) => t.id === spoof.id));

  console.log("\nsame category name, different users");
  const bBud = await B.call("POST", "/budgets", { category: "food", monthly_limit: 500 });
  ok("Bob can set his own Food budget", bBud.status === 201);
  ok("Alice's Food budget is still 1000", (await A.call("GET", "/budgets")).body[0].monthly_limit === 1000);
  ok("Bob's is 500", (await B.call("GET", "/budgets")).body[0].monthly_limit === 500);

  console.log("\nrecurring runs per user, without duplicates");
  ok("Alice /run creates nothing new", (await A.call("POST", "/recurring/run")).body.generated === 0);
  ok("Bob /run creates nothing", (await B.call("POST", "/recurring/run")).body.generated === 0);
  ok("Alice's count is unchanged", (await A.call("GET", "/transactions")).body.length === aCount);

  console.log("\nvalidation");
  ok("2026-02-31 is rejected", (await A.call("POST", "/transactions", { type: "Expense", amount: 5, category: "Food", date: "2026-02-31" })).status === 400);
  ok("2026-12-01 is accepted", (await A.call("POST", "/transactions", { type: "Expense", amount: 5, category: "Food", date: "2026-12-01" })).status === 201);

  console.log("\nAlice logs out");
  await A.call("POST", "/auth/logout");
  ok("her old cookie no longer works", (await A.call("GET", "/transactions")).status === 401);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
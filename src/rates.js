// Exchange rates for the currency converter.
// Source: open.er-api.com (free, no key, updates once a day, needs a credit link, throttles abusers).
// So: the server asks rarely, keeps the answer in the database, and every page reads it from there.
const db = require("./db");
const { CODES } = require("./currencies");

const URL_ = process.env.RATES_URL || "https://open.er-api.com/v6/latest/USD";
const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

const TIMEOUT_MS = Number(process.env.RATES_TIMEOUT_MS) || 4000;
const MIN_GAP_MS = process.env.RATES_MIN_GAP_MS !== undefined ? Number(process.env.RATES_MIN_GAP_MS) : 6 * HOUR;
const RETRY_MS = process.env.RATES_RETRY_MS !== undefined ? Number(process.env.RATES_RETRY_MS) : 30 * 60 * 1000;
const OLD_AFTER_MS = 3 * DAY; // past this the page says the rates are out of date
const MAX_JUMP = 0.25; // a currency does not move by a quarter between two daily updates

let inflight = null;
let lastFailure = 0;

function load() {
  const row = db.prepare("SELECT rates, as_of, fetched_at, next_update FROM fx WHERE id = 1").get();
  if (!row) return null;
  return {
    rates: JSON.parse(row.rates),
    asOf: row.as_of,
    fetchedAt: row.fetched_at,
    nextUpdate: row.next_update,
  };
}

// checks everything about the provider's answer before it is trusted
function parse(body, previous) {
  if (!body || body.result !== "success" || body.base_code !== "USD") {
    throw new Error("unexpected response");
  }
  if (!body.rates || typeof body.rates !== "object") throw new Error("no rates in response");

  const rates = {};
  for (const code of CODES) {
    const v = body.rates[code];
    if (typeof v !== "number" || !Number.isFinite(v) || v <= 0 || v > 1e6) {
      throw new Error(`bad rate for ${code}`);
    }
    rates[code] = v;
  }
  if (Math.abs(rates.USD - 1) > 1e-9) throw new Error("USD is not 1");

  if (previous && Date.now() - previous.fetchedAt < 30 * DAY) {
    for (const code of CODES) {
      if (Math.abs(rates[code] / previous.rates[code] - 1) > MAX_JUMP) {
        throw new Error(`${code} moved by more than ${MAX_JUMP * 100}%, not trusting it`);
      }
    }
  }

  const now = Date.now();
  const updated = Number(body.time_last_update_unix) * 1000;
  const next = Number(body.time_next_update_unix) * 1000;
  const asOf = Number.isFinite(updated) && updated > 0 ? new Date(updated).toISOString().slice(0, 10) : new Date(now).toISOString().slice(0, 10);
  // trust the provider's "next update" time, but never wait longer than a day and a half
  const nextUpdate = Number.isFinite(next) && next > now ? Math.min(next, now + 36 * HOUR) : now + DAY;

  return { rates, asOf, fetchedAt: now, nextUpdate };
}

function store(r) {
  db.prepare(
    `INSERT INTO fx (id, rates, as_of, fetched_at, next_update) VALUES (1, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET rates = excluded.rates, as_of = excluded.as_of,
       fetched_at = excluded.fetched_at, next_update = excluded.next_update`
  ).run(JSON.stringify(r.rates), r.asOf, r.fetchedAt, r.nextUpdate);
}

async function refresh() {
  const res = await fetch(URL_, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error("HTTP " + res.status);
  const text = await res.text();
  if (text.length > 200000) throw new Error("response is too large");

  const parsed = parse(JSON.parse(text), load());
  store(parsed);
  return parsed;
}

// at most one request at a time, however many pages ask
function refreshOnce() {
  if (!inflight) {
    inflight = refresh()
      .then(
        (r) => {
          lastFailure = 0;
          return r;
        },
        (err) => {
          lastFailure = Date.now();
          console.error("Exchange rates:", err.message);
          throw err;
        }
      )
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

// is it time to ask again?
function due(cached) {
  if (!cached) return true;
  const now = Date.now();
  if (now - cached.fetchedAt < MIN_GAP_MS) return false; // never more often than this
  return now >= cached.nextUpdate; // the provider says there is newer data
}

const shape = (c) => ({
  base: "USD",
  values: c.rates,
  asOf: c.asOf,
  fetchedAt: c.fetchedAt,
  old: Date.now() - c.fetchedAt > OLD_AFTER_MS,
});

// Returns the rates, or null if there are none at all.
// Old rates are served at once while a fresh copy is fetched in the background.
// With wait: true and nothing stored yet, it waits for the first answer (a few seconds at most).
async function current({ wait = false } = {}) {
  const cached = load();
  const mayTry = !lastFailure || Date.now() - lastFailure >= RETRY_MS;

  if (due(cached) && mayTry) {
    if (cached || !wait) refreshOnce().catch(() => {});
    else {
      try {
        return shape(await refreshOnce());
      } catch {
        return null;
      }
    }
  }
  return cached ? shape(cached) : null;
}

module.exports = { current, parse, CODES };
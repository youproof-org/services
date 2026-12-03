// Per-host request limits for the crawler, with back-off when a host rate-limits.
//
// Each host gets its own cap on requests in flight. On the site under test, a 429
// or 503 pauses the host until its Retry-After time (capped), retries the request,
// and halves the cap. Concurrent requests tend to get their 429s together, so the
// cap is halved at most once per cooldown window rather than once per response,
// which would drive it straight to the minimum.
//
// External hosts get the cap only. The crawler already ignores their 429s, and
// retrying does not help: Wikipedia kept answering 429 to one request at a time
// with 10s pauses, which only made the crawl slower.
//
// All of this runs on Node's single event loop: there are no data races, but any
// await between checking shared state and acting on it would let another request
// change it in between. Every check-then-act below is synchronous.

export const RATE_LIMIT_STATUSES = new Set([429, 503]);

const DEFAULT_BACKOFF_MS = 2000;
const MAX_BACKOFF_MS = 10000;
const COOLDOWN_MS = 5000;
const MAX_RATE_LIMIT_RETRIES = 2;
const MIN_LIMIT = 1;

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Retry-After as milliseconds from `nowMs`: delta-seconds or an HTTP date; null if absent/unparseable. */
export function parseRetryAfter(value, nowMs) {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed) * 1000;
  const at = Date.parse(trimmed);
  return Number.isNaN(at) ? null : Math.max(0, at - nowMs);
}

/**
 * @param {object} opts
 * @param {string} opts.internalHost      hostname of the site under test
 * @param {number} opts.internalLimit     requests in flight to the site under test
 * @param {number} opts.externalLimit     requests in flight to each other host
 * @param {(message: string) => void} [opts.log]
 */
export function createHostLimiter({
  internalHost,
  internalLimit,
  externalLimit,
  log = () => {},
  sleep = defaultSleep,
  now = Date.now,
  maxRateLimitRetries = MAX_RATE_LIMIT_RETRIES,
}) {
  const hosts = new Map();

  const stateFor = (host) => {
    let state = hosts.get(host);
    if (!state) {
      state = {
        limit: host === internalHost ? internalLimit : externalLimit,
        active: 0,
        waiting: [],
        pausedUntil: 0,
        cooldownUntil: 0,
        rateLimited: 0,
      };
      hosts.set(host, state);
    }
    return state;
  };

  async function acquire(state) {
    while (state.active >= state.limit) await new Promise((resolve) => state.waiting.push(resolve));
    state.active++;
  }

  function release(state) {
    state.active--;
    state.waiting.shift()?.();
  }

  function backOff(host, state, status, retryAfter) {
    const t = now();
    const pauseMs = Math.min(parseRetryAfter(retryAfter, t) ?? DEFAULT_BACKOFF_MS, MAX_BACKOFF_MS);
    state.pausedUntil = Math.max(state.pausedUntil, t + pauseMs);
    if (t < state.cooldownUntil) return;
    state.cooldownUntil = t + COOLDOWN_MS;
    const previous = state.limit;
    state.limit = Math.max(MIN_LIMIT, Math.floor(state.limit / 2));
    if (state.limit === previous) return;
    log(`crawl: ${host} answered ${status}; pausing it ${pauseMs}ms, requests in flight ${previous} -> ${state.limit}`);
  }

  /**
   * Run `send` (which returns a fetch Response) under `url`'s host limit. Returns
   * the response, or the last rate-limited one once the retries are used up.
   */
  async function run(url, send) {
    const host = new URL(url).hostname;
    const state = stateFor(host);
    const retries = host === internalHost ? maxRateLimitRetries : 0;
    await acquire(state);
    try {
      for (let attempt = 0; ; attempt++) {
        const waitMs = state.pausedUntil - now();
        if (waitMs > 0) await sleep(waitMs);
        const res = await send();
        if (!RATE_LIMIT_STATUSES.has(res.status)) return res;
        if (attempt >= retries) {
          state.rateLimited++;
          return res;
        }
        backOff(host, state, res.status, res.headers.get("retry-after"));
        await res.arrayBuffer().catch(() => {});
      }
    } finally {
      release(state);
    }
  }

  /** Hosts with requests still rate-limited after any retries: { host: { responses, finalLimit } }. */
  function rateLimitSummary() {
    const summary = {};
    for (const [host, state] of hosts) {
      if (state.rateLimited > 0) summary[host] = { responses: state.rateLimited, finalLimit: state.limit };
    }
    return summary;
  }

  return { run, rateLimitSummary };
}

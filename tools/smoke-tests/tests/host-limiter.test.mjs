// Per-host request limits and rate-limit back-off, with a fake `send` and an
// instant `sleep`, so no network or real waiting is involved.

import assert from "node:assert/strict";
import { test } from "node:test";

import { createHostLimiter, parseRetryAfter } from "../lib/host-limiter.mjs";

const response = (status, headers = {}) => new Response(status === 204 ? null : "body", { status, headers });

function tracker() {
  const active = new Map();
  const max = new Map();
  return {
    max,
    async send(host, status = 200, delayMs = 5) {
      active.set(host, (active.get(host) ?? 0) + 1);
      max.set(host, Math.max(max.get(host) ?? 0, active.get(host)));
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      active.set(host, active.get(host) - 1);
      return response(status);
    },
  };
}

test("each host is capped at its own limit, independently of other hosts", async () => {
  const limiter = createHostLimiter({ internalHost: "site.test", internalLimit: 3, externalLimit: 2 });
  const t = tracker();
  const jobs = [];
  for (let i = 0; i < 12; i++) {
    jobs.push(limiter.run("https://site.test/p", () => t.send("site.test")));
    jobs.push(limiter.run("https://wiki.test/p", () => t.send("wiki.test")));
    jobs.push(limiter.run("https://other.test/p", () => t.send("other.test")));
  }
  await Promise.all(jobs);

  assert.equal(t.max.get("site.test"), 3);
  assert.equal(t.max.get("wiki.test"), 2);
  assert.equal(t.max.get("other.test"), 2);
});

test("a burst of concurrent 429s from the site under test halves its limit once, honours Retry-After, and retries", async () => {
  const sleeps = [];
  const logs = [];
  const limiter = createHostLimiter({
    internalHost: "site.test",
    internalLimit: 8,
    externalLimit: 2,
    sleep: async (ms) => void sleeps.push(ms),
    log: (m) => logs.push(m),
  });
  const attempts = new Map();
  const send = (id) => async () => {
    const n = (attempts.get(id) ?? 0) + 1;
    attempts.set(id, n);
    await new Promise((resolve) => setTimeout(resolve, 5));
    return n === 1 ? response(429, { "retry-after": "3" }) : response(200);
  };

  const results = await Promise.all(
    Array.from({ length: 8 }, (_, id) => limiter.run("https://site.test/p", send(id))),
  );

  assert.ok(results.every((r) => r.status === 200), "every request succeeds on retry");
  assert.deepEqual(limiter.rateLimitSummary(), {}, "nothing left rate-limited after the retries");
  assert.equal(logs.length, 1, "one halving logged for the burst");
  assert.match(logs[0], /site\.test answered 429; pausing it 3000ms, requests in flight 8 -> 4/);
  assert.ok(sleeps.length > 0 && sleeps.every((ms) => ms > 0 && ms <= 3000), `paused up to Retry-After: ${sleeps}`);
});

test("the site under test gets the last 429 back once its retries are used up", async () => {
  const limiter = createHostLimiter({
    internalHost: "site.test",
    internalLimit: 4,
    externalLimit: 2,
    sleep: async () => {},
    maxRateLimitRetries: 2,
  });
  let calls = 0;
  const res = await limiter.run("https://site.test/p", async () => {
    calls++;
    return response(429);
  });

  assert.equal(res.status, 429);
  assert.equal(calls, 3);
  assert.deepEqual(limiter.rateLimitSummary(), { "site.test": { responses: 1, finalLimit: 2 } });
});

test("an external 429 is returned at once, with no retry, pause or lower limit", async () => {
  const sleeps = [];
  const limiter = createHostLimiter({
    internalHost: "site.test",
    internalLimit: 4,
    externalLimit: 2,
    sleep: async (ms) => void sleeps.push(ms),
  });
  let calls = 0;
  const res = await limiter.run("https://wiki.test/p", async () => {
    calls++;
    return response(429, { "retry-after": "5" });
  });

  assert.equal(res.status, 429);
  assert.equal(calls, 1);
  assert.deepEqual(sleeps, []);
  assert.deepEqual(limiter.rateLimitSummary(), { "wiki.test": { responses: 1, finalLimit: 2 } });
});

test("a send that throws releases its slot", async () => {
  const limiter = createHostLimiter({ internalHost: "site.test", internalLimit: 1, externalLimit: 1 });
  await assert.rejects(limiter.run("https://site.test/a", async () => {
    throw new Error("network down");
  }));
  const res = await limiter.run("https://site.test/b", async () => response(200));
  assert.equal(res.status, 200);
});

test("parseRetryAfter reads delta-seconds and HTTP dates", () => {
  const now = Date.parse("2026-12-03T12:00:00Z");
  assert.equal(parseRetryAfter("5", now), 5000);
  assert.equal(parseRetryAfter("Thu, 03 Dec 2026 12:00:07 GMT", now), 7000);
  assert.equal(parseRetryAfter("Thu, 03 Dec 2026 11:00:00 GMT", now), 0);
  assert.equal(parseRetryAfter("soon", now), null);
  assert.equal(parseRetryAfter(null, now), null);
});

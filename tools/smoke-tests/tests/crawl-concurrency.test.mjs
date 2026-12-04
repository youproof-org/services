// The crawl's worker pool, driven against a throwaway localhost site whose
// responses are delayed, so overlapping requests are observable.
//
// A single seed is the case that matters: the site has one locale, so the crawl
// starts from one page. Workers that quit on a momentarily empty queue leave the
// whole crawl on one worker, which once made the quality gate run serially.

process.env.WORKER_DOMAIN ??= "crawl-concurrency.invalid";

import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";

const { runCrawl } = await import("../scripts/crawl.mjs");

const PAGE_COUNT = 12;
const RESPONSE_DELAY_MS = 40;

async function crawlDelayedSite(concurrency, options = {}) {
  let active = 0;
  let maxActive = 0;
  const server = createServer(async (req, res) => {
    active++;
    maxActive = Math.max(maxActive, active);
    await new Promise((resolve) => setTimeout(resolve, RESPONSE_DELAY_MS));
    active--;
    const path = new URL(req.url, "http://x").pathname;
    if (path === "/hu") {
      const links = Array.from({ length: PAGE_COUNT }, (_, i) => `<a href="/hu/p${i}">p</a>`).join("");
      res.writeHead(200, { "content-type": "text/html" });
      res.end(`<!doctype html><html lang="hu"><body>${links}</body></html>`);
    } else if (path.startsWith("/hu/p")) {
      res.writeHead(200, { "content-type": "text/html" });
      res.end(`<!doctype html><html lang="hu"><body><img src="/img${path.slice(5)}.png"></body></html>`);
    } else if (path.startsWith("/img")) {
      res.writeHead(200, { "content-type": "image/png" });
      res.end("png");
    } else {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("not found");
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    const result = await runCrawl({ domain: "127.0.0.1", start: origin, starts: [`${origin}/hu`], concurrency, ...options });
    return { result, maxActive };
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("a single-seed crawl runs its pages on every worker, not one", async () => {
  const { result, maxActive } = await crawlDelayedSite(4);

  assert.equal(result.pageCount, PAGE_COUNT + 1);
  assert.equal(result.brokenInternal.length, 0);
  assert.ok(maxActive >= 4, `expected at least 4 overlapping requests, saw ${maxActive}`);
});

test("the crawl finishes and checks every page and asset when the queue drains repeatedly", async () => {
  const { result } = await crawlDelayedSite(3);

  assert.equal(result.pageCount, PAGE_COUNT + 1);
  for (let i = 0; i < PAGE_COUNT; i++) {
    assert.ok([...result.checked].some((u) => u.endsWith(`/img${i}.png`)), `img${i}.png checked`);
  }
});

test("requests to the site under test stay within its limit, whatever the worker count", async () => {
  const { result, maxActive } = await crawlDelayedSite(5, { internalRequestLimit: 3 });

  assert.equal(result.pageCount, PAGE_COUNT + 1);
  assert.equal(result.brokenInternal.length, 0);
  assert.ok(maxActive <= 3, `expected at most 3 overlapping requests, saw ${maxActive}`);
  assert.ok(maxActive >= 2, `expected the limit to still allow overlap, saw ${maxActive}`);
});

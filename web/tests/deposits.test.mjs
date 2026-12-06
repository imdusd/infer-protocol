// imdusd.com/deposits, the X player card of the sIMD in the v1 vault: its series (src/deposits-series.ts) and its
// framing (worker/frame.js): X may frame /deposits and nothing else on imdusd.com, and infer.imdusd.com's cards are
// unchanged by the shared helper. public-check --launch checks the built page's player tags.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { moveOf, rebuild, windowOf, TOPICS, VAULT, shares } from "../src/deposits-series.ts";
import site from "../worker/index.js";
import infer from "../worker/infer.js";
import { FRAME_ANCESTORS, IMDUSD_FRAMEABLE } from "../worker/frame.js";

const w = (n) => BigInt(n).toString(16).padStart(64, "0");
const S = 10n ** 24n; // one sIMD
let index = 0;
const log = (topic, words, block, t = 1_800_000_000 + block) => ({
  address: VAULT.toLowerCase(),
  blockNumber: `0x${block.toString(16)}`,
  blockTimestamp: `0x${t.toString(16)}`,
  transactionHash: `0x${w(++index)}`,
  logIndex: `0x${(index % 7).toString(16)}`,
  topics: [topic, `0x${w(1)}`],
  data: `0x${words.map(w).join("")}`,
});

test("each vault event moves the vault's sIMD by what left or entered it", () => {
  assert.equal(moveOf(log(TOPICS.lock, [5n * S], 10)).delta, 5n * S);
  assert.equal(moveOf(log(TOPICS.free, [2n * S], 11)).delta, -2n * S);
  // Bite(owner, liquidator, debtRepaid, collateralSeized): the seized collateral leaves.
  assert.equal(moveOf(log(TOPICS.bite, [10n ** 18n, 3n * S], 12)).delta, -3n * S);
  // Cash(..., burned, gemOut, reserveOut, debtCancelled, feeBps): only the part not paid from the reserve leaves the vault.
  assert.equal(moveOf(log(TOPICS.cash, [1n, 4n * S, 4n * S, 0n, 50n], 13)).delta, 0n);
  assert.equal(moveOf(log(TOPICS.cash, [1n, 4n * S, 1n * S, 0n, 50n], 14)).delta, -3n * S);
  const m = moveOf(log(TOPICS.lock, [1n], 20, 1_800_000_123));
  assert.deepEqual([m.block, m.t], [20, 1_800_000_123]);
});

test("anything else is refused, never read as zero", () => {
  assert.throws(() => moveOf(log(`0x${w(99)}`, [1n], 10)), /unexpected/);
  assert.throws(() => moveOf({ ...log(TOPICS.lock, [1n], 10), address: "0x" + "11".repeat(20) }), /malformed/);
  assert.throws(() => moveOf({ ...log(TOPICS.lock, [1n], 10), blockTimestamp: null }), /malformed/);
  assert.throws(() => moveOf({ ...log(TOPICS.lock, [1n], 10), removed: true }), /malformed/);
  assert.throws(() => moveOf({ ...log(TOPICS.lock, [1n], 10), data: "0x12" }), /malformed/);
  assert.throws(() => moveOf(log(TOPICS.bite, [1n], 10)), /unexpected/); // too few words
});

test("the series is rebuilt backwards from the anchor balance, one point per block", () => {
  const moves = [
    moveOf(log(TOPICS.lock, [10n * S], 100)),
    moveOf(log(TOPICS.lock, [5n * S], 200)),
    moveOf(log(TOPICS.free, [3n * S], 200)),
    moveOf(log(TOPICS.free, [1n * S], 300)),
    moveOf(log(TOPICS.lock, [50n * S], 900)), // after the anchor: ignored
  ];
  const points = rebuild(moves, 11n * S, 400);
  assert.deepEqual(
    points.map((p) => [p.block, shares(p.shares)]),
    [
      [99, 0],
      [100, 10],
      [200, 12],
      [300, 11],
    ],
  );
  assert.deepEqual(rebuild([], 7n * S, 400), []);
});

test("a range starts at the value in force at its start", () => {
  const day = 86_400;
  const p = (d, v) => ({ t: d * day, block: d, shares: BigInt(v) * S });
  const points = [p(0, 0), p(1, 10), p(20, 30), p(28, 40), p(30, 40)];
  const week = windowOf(points, 7);
  assert.equal(week.t0, 23 * day);
  assert.equal(shares(week.base.shares), 30);
  assert.deepEqual(week.points.map((q) => [q.t / day, shares(q.shares)]), [[23, 30], [28, 40], [30, 40]]);
  const all = windowOf(points, 0);
  assert.equal(all.t0, 0);
  assert.equal(all.points.length, points.length);
  // Since launch starts from the empty vault, even when the first deposit shares its block's time.
  assert.equal(shares(windowOf([p(1, 0), p(1, 12), p(5, 20)], 0).base.shares), 0);
});

const DENY_CSP = "default-src 'none'; script-src 'self'; frame-ancestors 'none'; base-uri 'self'";
const assets = (status = 200) => ({
  ASSETS: {
    fetch: async (req) =>
      new Response(`asset ${new URL(req.url).pathname}`, {
        status,
        headers: { "Content-Type": "text/html", "Content-Security-Policy": DENY_CSP, "X-Frame-Options": "DENY" },
      }),
  },
});
const get = (host, path) => new Request(`https://${host}${path}`, { headers: { accept: "text/html" } });
const framedByX = (res) =>
  res.headers.get("Content-Security-Policy").includes(FRAME_ANCESTORS) && !res.headers.has("X-Frame-Options");
const denied = (res) =>
  res.headers.get("Content-Security-Policy")?.includes("frame-ancestors 'none'") && res.headers.get("X-Frame-Options") === "DENY";

test("imdusd.com: X may frame /deposits, and only /deposits", async () => {
  const card = await site.fetch(get("imdusd.com", "/deposits"), assets());
  assert.ok(framedByX(card));
  assert.equal(await card.text(), "asset /deposits");
  // The rest of the policy is untouched.
  assert.match(card.headers.get("Content-Security-Policy"), /^default-src 'none'; script-src 'self'; frame-ancestors https:\/\/x\.com/);
  for (const path of ["/", "/docs/", "/stats/", "/deposits/", "/deposits/x", "/terminal/"])
    assert.ok(denied(await site.fetch(get("imdusd.com", path), assets())), `${path} must stay unframeable`);
  // A redirect or error passes through as the assets answered it.
  const missing = await site.fetch(get("imdusd.com", "/deposits.html"), assets(307));
  assert.equal(missing.status, 307);
  assert.ok(denied(missing));
});

test("infer.imdusd.com still frames /buy/ and /97/ for X alone", async () => {
  for (const path of ["/buy/", "/97/"]) assert.ok(framedByX(await infer.fetch(get("infer.imdusd.com", path), assets())), path);
  for (const path of ["/", "/claim/", "/deposits"]) assert.ok(denied(await infer.fetch(get("infer.imdusd.com", path), assets())), path);
});

test("wrangler runs the Worker first for exactly the card's paths (so the rest never leave _headers)", () => {
  const jsonc = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, "");
  const first = JSON.parse(jsonc).assets.run_worker_first;
  for (const p of IMDUSD_FRAMEABLE) assert.ok(first.includes(p), `run_worker_first lacks ${p}`);
  assert.ok(!first.includes("/*") && !first.some((p) => p.startsWith("/deposits") && p !== "/deposits" && p !== "/deposits.html"));
  assert.deepEqual([...IMDUSD_FRAMEABLE].sort(), ["/deposits", "/deposits.html"]);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { parseIntent, intentStage, pausedWhy, INTENT_LIFETIME } from "../src/borrowIntent.ts";

const who = { account: "0xAbC0000000000000000000000000000000000001", chainId: 1, vault: "0x0b69F8DA8D8cE521d74Ea69a7A3475B77302EF82" };
const good = { ...who, amount: "250000000000000000000", at: 1_800_000_000 };
const j = (o) => JSON.stringify(o);

test("a stored intent for this wallet, chain and vault is read back", () => {
  assert.deepEqual(parseIntent(j(good), who), good);
  assert.deepEqual(parseIntent(j({ ...good, account: who.account.toLowerCase() }), who)?.amount, good.amount);
});

test("another wallet's, chain's or vault's intent is never offered", () => {
  assert.equal(parseIntent(j({ ...good, account: "0x0000000000000000000000000000000000000002" }), who), undefined);
  assert.equal(parseIntent(j({ ...good, chainId: 11155111 }), who), undefined);
  assert.equal(parseIntent(j({ ...good, vault: "0x0000000000000000000000000000000000000003" }), who), undefined);
});

test("malformed storage reads as no intent", () => {
  for (const bad of [null, "", "{", "null", "[]", j({ ...good, amount: "0" }), j({ ...good, amount: "-5" }),
    j({ ...good, amount: "1e21" }), j({ ...good, amount: 250 }), j({ ...good, at: "soon" }), j({ ...good, at: 0 }),
    j({ ...good, amount: "9".repeat(79) })])
    assert.equal(parseIntent(bad, who), undefined, String(bad));
});

test("stages: waits while paused, ready when fresh, capped, and expires after the lifetime", () => {
  const now = BigInt(good.at) + 600n;
  assert.equal(intentStage(good, { fresh: false, capReached: false, now }), "waiting");
  assert.equal(intentStage(good, { fresh: true, capReached: false, now }), "ready");
  assert.equal(intentStage(good, { fresh: true, capReached: true, now }), "capped");
  assert.equal(intentStage(good, { fresh: true, capReached: false, now: BigInt(good.at + INTENT_LIFETIME) }), "ready");
  assert.equal(intentStage(good, { fresh: true, capReached: false, now: BigInt(good.at + INTENT_LIFETIME + 1) }), "expired");
  assert.equal(intentStage(good, { fresh: false, capReached: false, now: BigInt(good.at) - 30n }), "waiting");
});

const now = 100_000n;
const f = (value, ageS, stale = false, maxAge = 3600n) => ({ value, updated: now - ageS, stale, maxAge });
const fresh = { PriceFeed: f(1000n, 60n), SpotFeed: f(1000n, 60n), NhiFeed: f(9n, 60n), USD: f(5n, 60n), Collateral: f(5n, 60n) };

test("says which reading is old, how old, and how long the vault accepts one", () => {
  const why = pausedWhy({ ...fresh, PriceFeed: f(1000n, 6n * 3600n + 120n, true), SpotFeed: f(1000n, 5400n, true) }, 500n, now);
  assert.match(why, /^Borrowing is paused: the IMD price is 6h 2m old \(the vault accepts one for 1h\), and the spot check is 1h 30m old/);
  assert.match(why, /A fresh update reopens it\.$/);
});

test("network health alone can pause it, with its own lifetime", () => {
  const why = pausedWhy({ ...fresh, NhiFeed: f(9n, 26n * 3600n, true, 86400n) }, 500n, now);
  assert.match(why, /network health reading is 26h old \(the vault accepts one for 24h\)/);
  assert.doesNotMatch(why, /IMD price is/);
});

test("fresh but disagreeing: names the gap and the allowance", () => {
  const why = pausedWhy({ ...fresh, SpotFeed: f(1075n, 60n) }, 500n, now);
  assert.match(why, /7\.5% apart, and the vault allows 5%/);
});

test("a feed that never published says so; fresh, agreeing feeds give no reason", () => {
  assert.match(pausedWhy({ ...fresh, SpotFeed: undefined }, 500n, now), /spot check has never been published/);
  assert.equal(pausedWhy(fresh, 500n, now), "");
});

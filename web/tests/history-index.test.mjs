// The browser's use of the public history index (src/history-index.ts via history.ts and peg-logs.ts), against the real
// /api/v1 handler (worker/history-api.js) over node:sqlite: the index serves [floor, through − 12], the chain only the
// rest, and every way the index can be unusable falls back to the chain path silently.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { handleHistoryApi } from "../worker/history-api.js";
import { encodeAbiParameters, encodeEventTopics, getAddress } from "viem";

const scratch = new URL("../../test/scratch/history-index-module.mjs", import.meta.url);
await mkdir(new URL(".", scratch), { recursive: true });
const siteStub = new URL("../../test/scratch/history-index-site-stub.mjs", import.meta.url);
await writeFile(
  siteStub,
  'export const appRoot = () => new URL("http://localhost/");\nexport const href = (p = "") => new URL(p, appRoot()).href;\nexport const TERMINAL = true;\nexport const WHITEPAPER = "";\nexport const SiteHeader = () => null;\n',
);
const entry = new URL("../../test/scratch/history-index-entry.ts", import.meta.url);
const src = (f) => JSON.stringify(new URL(`../src/${f}`, import.meta.url).pathname);
await writeFile(entry, `export * from ${src("history.ts")};\nexport * from ${src("peg-logs.ts")};\nexport * from ${src("history-index.ts")};\n`);
const { build } = await import("vite");
await build({
  root: new URL("..", import.meta.url).pathname,
  configFile: false,
  logLevel: "silent",
  mode: "test",
  resolve: { alias: [{ find: /^\.\/site$/, replacement: siteStub.pathname }] },
  ssr: { noExternal: true, target: "node" },
  build: {
    ssr: entry.pathname,
    outDir: new URL(".", scratch).pathname,
    emptyOutDir: false,
    minify: false,
    sourcemap: false,
    rolldownOptions: { output: { entryFileNames: "history-index-module.mjs" } },
  },
});
const M = await import(scratch.href);

const SPEC = JSON.parse(await readFile(new URL("../public-logs.json", import.meta.url), "utf8"));
const SCHEMA = await readFile(new URL("./fixture-public-schema.sql", import.meta.url), "utf8");
const HEAD = 26_215_600;
const THROUGH = HEAD - 20;
const F = SPEC.floor;
const GROUP = Object.values(SPEC.history);
const h32 = (n) => `0x${BigInt(n).toString(16).padStart(64, "0")}`;
const word = (n) => BigInt.asUintN(256, BigInt(n)).toString(16).padStart(64, "0");
const pad = (a) => `0x${"0".repeat(24)}${a.slice(2)}`;
const T = SPEC.pegPool.topics;
const PM = SPEC.pegPool.poolManager;
const POSM = SPEC.pegPool.positionManager;

const PRICE_ABI = JSON.parse(await readFile(new URL("../public/abi/PriceFeed.json", import.meta.url), "utf8"));
const priceT = { address: SPEC.history.priceFeed, abi: PRICE_ABI };
/**
 * One synthetic chain: logs of every history contract, the peg pool and one position NFT, up to HEAD. `quiet`: the
 * history contracts' last log is QUIET blocks before the head (none in the tail or the open window, as on mainnet
 * when the feeds pause). `points`: the price feed's logs are real ValueUpdated + AttestationAccepted pairs.
 */
const QUIET = 3_000;
function chain({ quiet = false, points = false } = {}) {
  const out = [];
  const add = (address, block, topics, data = "0x", logIndex = out.length % 9, tx = h32(block * 100 + out.length)) =>
    out.push({ address, topics, data, blockNumber: `0x${block.toString(16)}`, logIndex: `0x${logIndex.toString(16)}`, transactionHash: tx });
  const end = quiet ? HEAD - QUIET : HEAD;
  GROUP.forEach((a, k) => {
    if (a === SPEC.history.workOracle) return; // one contract with no logs at all
    for (let b = F + 5 + k; b <= end; b += 4_321) {
      if (points && a === SPEC.history.priceFeed) {
        const tx = h32(b * 100 + 77);
        add(a, b, encodeEventTopics({ abi: PRICE_ABI, eventName: "ValueUpdated" }), encodeAbiParameters([{ type: "uint256" }, { type: "uint64" }], [BigInt(b) * 10n ** 12n, BigInt(b)]), 1, tx);
        add(a, b, encodeEventTopics({ abi: PRICE_ABI, eventName: "AttestationAccepted", args: { requestId: h32(b) } }), `0x${word(b + 1)}`, 2, tx);
      } else add(a, b, [h32(0xe0 + k)], `0x${word(b)}`);
    }
    if (!quiet) add(a, HEAD - 3, [h32(0xe0 + k)]); // inside the chain's tail
  });
  const P = SPEC.pegPool.fromBlock;
  add(PM, P, [T.initialize, SPEC.pegPool.poolId], `0x${word(0)}${word(0)}${word(0)}${word(0)}${word(-276325)}`);
  add(PM, P + 9, [T.modifyLiquidity, SPEC.pegPool.poolId, pad(POSM)], `0x${word(-276424)}${word(-276224)}${word(1000)}${word(451683)}`);
  add(POSM, P + 9, [SPEC.pegPool.transfer, h32(0), pad("0x" + "cd".repeat(20)), h32(451683)]);
  for (let b = P + 50; b <= HEAD; b += 3_000) add(PM, b, [T.swap, SPEC.pegPool.poolId, pad("0x" + "ab".repeat(20))], `0x${word(1)}${word(2)}${word(3)}${word(4)}${word(-276330)}`);
  add(PM, HEAD - 2, [T.swap, SPEC.pegPool.poolId, pad("0x" + "ab".repeat(20))], `0x${word(1)}${word(2)}${word(3)}${word(4)}${word(-276331)}`);
  add(POSM, HEAD - 1, [SPEC.pegPool.transfer, pad("0x" + "cd".repeat(20)), pad("0x" + "dd".repeat(20)), h32(451683)]);
  return out;
}
const LOGS = chain();
const inRange = (l, a, b) => BigInt(l.blockNumber) >= BigInt(a) && BigInt(l.blockNumber) <= BigInt(b);
const matches = (l, p) => [p.address].flat().map((x) => x.toLowerCase()).includes(l.address) && (p.topics ?? []).every((t, k) => t == null || [t].flat().includes(l.topics[k]));

function indexDb({ through = THROUGH, unverified, logs = LOGS } = {}) {
  const raw = new DatabaseSync(":memory:");
  raw.exec(SCHEMA);
  const ins = raw.prepare("INSERT INTO logs (address, block_number, log_index, tx_hash, block_time, topic0, topic1, topic2, topic3, data) VALUES (?,?,?,?,?,?,?,?,?,?)");
  for (const l of logs) if (BigInt(l.blockNumber) <= BigInt(through)) ins.run(l.address, Number(BigInt(l.blockNumber)), Number(BigInt(l.logIndex)), l.transactionHash, 1, l.topics[0] ?? null, l.topics[1] ?? null, l.topics[2] ?? null, l.topics[3] ?? null, l.data);
  raw.prepare("INSERT INTO meta VALUES ('through', ?)").run(String(through));
  if (unverified) raw.prepare("INSERT INTO meta VALUES ('unverified', ?)").run(JSON.stringify(unverified));
  const make = (text, args = []) => ({ bind: (...a) => make(text, a), all: async () => ({ results: raw.prepare(text).all(...args) }) });
  return { prepare: (t) => make(t) };
}

/**
 * A runtime whose chain is `logs` (LOGS), recording every eth_getLogs; fetch routes /api/v1 to the real handler.
 * `rpc: "empty"` is a provider that silently answers [] to every range; `viem` answers in viem's shape (bigint
 * block, number index) as the real client does. `blockscout(u)` answers eth.blockscout.com; without it any explorer
 * request fails the test's read (counted in `explorerCalls`).
 */
function setup({ host = "imdusd.com", logs = LOGS, db = indexDb({ logs }), api, rpc, viem = false, blockscout } = {}) {
  const ranges = [];
  const apiCalls = [];
  const explorerCalls = [];
  globalThis.location = { hostname: host, origin: `https://${host}` };
  globalThis.localStorage = { getItem: () => null, setItem: () => {} };
  globalThis.fetch = async (url) => {
    const u = new URL(String(url));
    if (u.hostname.endsWith("blockscout.com")) {
      explorerCalls.push(u.pathname + u.search);
      if (blockscout) return blockscout(u);
      throw Error(`unexpected explorer fetch ${url}`);
    }
    if (!u.pathname.startsWith("/api/v1/")) throw Error(`unexpected fetch ${url}`);
    apiCalls.push(u.pathname + u.search);
    if (api) return api(u);
    return handleHistoryApi(new Request(u), { PUBLIC_DB: db }, { cache: null });
  };
  const getLogs = async (p) => {
    ranges.push([Number(p.fromBlock), Number(p.toBlock)]);
    if (rpc === "empty") return [];
    const got = logs.filter((l) => inRange(l, p.fromBlock, p.toBlock) && matches(l, p));
    return viem ? got.map((l) => ({ ...l, blockNumber: BigInt(l.blockNumber), logIndex: Number(BigInt(l.logIndex)), removed: false })) : got;
  };
  const client = {
    getLogs,
    request: async ({ method, params }) => {
      assert.equal(method, "eth_getLogs");
      return getLogs(params[0]);
    },
  };
  const r = { config: { chainId: 1, launchId: SPEC.launchId }, client };
  M.historyGroup(r, GROUP);
  return { r, ranges, apiCalls, explorerCalls };
}
/** Blockscout's v2 address-logs answer for `logs`: newest first, one page, its own field names, checksummed address,
 * topics padded with null, upper-case hex in the transaction hash (normalize() must not care). `bad` edits each item. */
const blockscoutFrom = (logs, bad = (x) => x) => (u) => {
  const m = u.pathname.match(/addresses\/(0x[0-9a-fA-F]{40})\/logs$/);
  if (!m) return new Response("not found", { status: 404 });
  const items = logs
    .filter((l) => l.address === m[1].toLowerCase())
    .map((l) => ({
      address: { hash: getAddress(l.address), is_contract: true },
      block_number: Number(BigInt(l.blockNumber)),
      index: Number(BigInt(l.logIndex)),
      transaction_hash: "0x" + l.transactionHash.slice(2).toUpperCase(),
      data: l.data,
      topics: [...l.topics, null, null, null, null].slice(0, 4),
      decoded: null,
    }))
    .reverse()
    .map(bad);
  return Response.json({ items, next_page_params: null });
};
const vault = { address: SPEC.history.vault, abi: [] };
const oracle = { address: SPEC.history.workOracle, abi: [] };
const keys = (logs) => logs.map((l) => `${BigInt(l.blockNumber)}:${Number(BigInt(l.logIndex))}`);

test("history: the index serves up to through − 12, the chain only the tail, and the result is the chain's", async () => {
  const { r, ranges, apiCalls } = setup();
  const h = await M.history(r, vault, BigInt(HEAD));
  assert.equal(h.source, "Index");
  assert.equal(h.index, BigInt(THROUGH));
  const want = LOGS.filter((l) => l.address === SPEC.history.vault);
  assert.deepEqual(keys(h.logs), keys(want));
  // Chain reads: only the aligned window(s) holding (through − 12, head].
  assert.ok(ranges.length <= 2, JSON.stringify(ranges));
  for (const [, b] of ranges) assert.ok(b >= THROUGH - 11);
  // Index reads: meta plus one request per aligned 50,000-block chunk.
  assert.equal(apiCalls.filter((c) => c.startsWith("/api/v1/meta")).length, 1);
  assert.equal(apiCalls.filter((c) => c.startsWith("/api/v1/logs")).length, 2);
  // The other contracts of the group come from the same index answer: no further API request.
  const before = apiCalls.length;
  const o = await M.history(r, oracle, BigInt(HEAD));
  assert.equal(o.logs.length, 0, "a contract with no logs is believed from the verified index, not sent to Blockscout");
  assert.equal(apiCalls.length, before);
});

test("history: the same answer whether through the index or the chain alone", async () => {
  const a = setup();
  const viaIndex = await M.history(a.r, { address: SPEC.history.priceFeed, abi: [] }, BigInt(HEAD));
  const b = setup({ host: "localhost" });
  const viaChain = await M.history(b.r, { address: SPEC.history.priceFeed, abi: [] }, BigInt(HEAD));
  assert.equal(viaChain.source, "RPC");
  assert.deepEqual(keys(viaIndex.logs), keys(viaChain.logs));
  assert.deepEqual(b.apiCalls, [], "off imdusd.com the API is never asked");
  assert.ok(b.ranges.length >= 10, "the chain path reads every window from the floor");
});

for (const [name, opts] of [
  ["unverified", { db: indexDb({ unverified: { windows: [[1, 2]] } }) }],
  ["more than 30 minutes behind the head", { db: indexDb({ through: HEAD - 400 }) }],
  ["failing (HTTP 500)", { api: () => new Response("x", { status: 500 }) }],
  ["malformed", { api: (u) => Response.json(u.pathname.endsWith("meta") ? { chainId: 1, through: THROUGH, unverified: false, floor: F, addresses: SPEC.history } : { logs: [{ address: SPEC.history.vault, blockNumber: "nope" }], through: THROUGH, unverified: false, next: null }) }],
  ["another chain", { api: () => Response.json({ chainId: 11155111, through: THROUGH, unverified: false, floor: F, addresses: SPEC.history }) }],
  ["unreachable", { api: () => Promise.reject(Error("network")) }],
]) {
  test(`history: an index that is ${name} falls back to the chain silently`, async () => {
    const { r, ranges } = setup(opts);
    const h = await M.history(r, vault, BigInt(HEAD));
    assert.equal(h.source, "RPC");
    assert.deepEqual(keys(h.logs), keys(LOGS.filter((l) => l.address === SPEC.history.vault)));
    assert.ok(ranges.length >= 10);
  });
}

test("history: a refresh inside the tail reads the chain only, and still says its history came from the index", async () => {
  const { r, ranges, apiCalls } = setup();
  await M.history(r, vault, BigInt(HEAD));
  ranges.length = 0;
  const again = await M.history(r, vault, BigInt(HEAD + 5));
  assert.equal(again.source, "Index");
  assert.ok(ranges.length <= 2);
  assert.ok(apiCalls.filter((c) => c.startsWith("/api/v1/logs")).length <= 2, "no new index read for a tail refresh");
});

test("opt-in off imdusd.com: localStorage imdusd:history-index = same-origin", async () => {
  const s = setup({ host: "localhost" });
  globalThis.localStorage = { getItem: (k) => (k === "imdusd:history-index" ? "same-origin" : null), setItem: () => {} };
  const h = await M.history(s.r, vault, BigInt(HEAD));
  assert.equal(h.source, "Index");
  assert.ok(s.apiCalls.length >= 2);
});

test("peg pool: logs and position transfers from the index, the chain only for the tail, same as the chain alone", async () => {
  const a = setup();
  const viaIndex = await M.pegPoolLogs(a.r, HEAD);
  for (const [, b] of a.ranges) assert.ok(b >= THROUGH - 11, "only tail windows from the chain");
  const b = setup({ host: "localhost" });
  const viaChain = await M.pegPoolLogs(b.r, HEAD);
  const k = (x) => x.map((l) => `${BigInt(l.blockNumber)}:${BigInt(l.logIndex)}`).sort();
  assert.deepEqual(k(viaIndex.pool), k(viaChain.pool));
  assert.deepEqual(k(viaIndex.nft), k(viaChain.nft));
  assert.equal(viaIndex.nft.length, 2, "the mint and the later move");
  assert.ok(viaIndex.pool.some((l) => l.topics[0] === T.initialize));
  assert.ok(a.ranges.length < b.ranges.length / 3, `${a.ranges.length} vs ${b.ranges.length} chain reads`);
});

test("a quiet tail (no log since well before the index's end) is read once from the last indexed log and believed", async () => {
  // Mainnet 2026-12-04: no history-group log in the last ~4,000 blocks, so the open RPC window was empty, "unverified",
  // and the index path was dropped for the whole chain path and then Blockscout (which was answering 500).
  const logs = chain({ quiet: true });
  const s = setup({ logs });
  const h = await M.history(s.r, vault, BigInt(HEAD));
  assert.equal(h.source, "Index");
  assert.equal(h.through, BigInt(HEAD));
  assert.deepEqual(keys(h.logs), keys(logs.filter((l) => l.address === SPEC.history.vault)));
  assert.ok(!M.indexOnly(h), "the chain's tail was read: not index only");
  assert.deepEqual(s.explorerCalls, [], "Blockscout is never asked");
  const group = new Set(GROUP);
  const anchor = Math.max(...logs.filter((l) => group.has(l.address) && BigInt(l.blockNumber) <= BigInt(THROUGH - 12)).map((l) => Number(BigInt(l.blockNumber))));
  assert.deepEqual(s.ranges, [[anchor, HEAD]], "one chain read, from the group's last indexed log to the head");
  // Every other contract of the group shares that read, and a refresh inside the tail still checks against the index.
  await M.history(s.r, { address: SPEC.history.treasury, abi: [] }, BigInt(HEAD));
  assert.equal(s.ranges.length, 1);
  const again = await M.history(s.r, vault, BigInt(HEAD + 5));
  assert.equal(again.source, "Index");
  assert.equal(again.through, BigInt(HEAD + 5));
  assert.deepEqual(s.explorerCalls, []);
});

test("a provider that silently answers [] for the tail is caught, and with Blockscout down the index alone is shown to its end", async () => {
  const logs = chain({ quiet: true });
  const s = setup({ logs, rpc: "empty", blockscout: () => new Response("busy", { status: 500 }) });
  const h = await M.history(s.r, vault, BigInt(HEAD));
  assert.ok(s.explorerCalls.length >= 1, "Blockscout was tried first");
  assert.equal(h.source, "Index");
  assert.equal(h.through, BigInt(THROUGH - 12), "never claimed past the index's verified end");
  assert.equal(h.index, BigInt(THROUGH));
  assert.ok(M.indexOnly(h));
  assert.deepEqual(keys(h.logs), keys(logs.filter((l) => l.address === SPEC.history.vault && BigInt(l.blockNumber) <= BigInt(THROUGH - 12))));
  // The chain tail disagreeing with the index (it answered [] where the index holds the anchor) is the same case.
  const busy = setup({ rpc: "empty", blockscout: () => new Response("busy", { status: 503 }) });
  const b = await M.history(busy.r, vault, BigInt(HEAD));
  assert.ok(M.indexOnly(b));
});

test("Blockscout's bad logs (empty transaction hash, seen 2026-12-04) are named as Blockscout's, and the index stands in", async () => {
  const noHash = blockscoutFrom(LOGS, (item) => ({ ...item, transaction_hash: "" }));
  const off = setup({ host: "localhost", rpc: "empty", blockscout: noHash });
  await assert.rejects(M.history(off.r, vault, BigInt(HEAD)), /Blockscout returned a bad log: Malformed history log \(transaction hash\)/);
  const on = setup({ rpc: "empty", blockscout: noHash });
  const h = await M.history(on.r, vault, BigInt(HEAD));
  assert.ok(M.indexOnly(h));
  assert.ok(h.logs.length > 0);
});

test("the same logs from the index, the RPC and Blockscout normalize and decode identically", async () => {
  const logs = chain({ points: true });
  // One at a time: setup() replaces the globals (location, fetch) each runtime reads.
  const hi = await M.history(setup({ logs, viem: true }).r, priceT, BigInt(HEAD));
  const hr = await M.history(setup({ logs, host: "localhost", viem: true }).r, priceT, BigInt(HEAD));
  const hb = await M.history(setup({ logs, host: "localhost", rpc: "empty", blockscout: blockscoutFrom(logs) }).r, priceT, BigInt(HEAD));
  assert.deepEqual([hi.source, hr.source, hb.source], ["Index", "RPC", "Blockscout"]);
  assert.ok(hi.logs.length > 20);
  assert.deepEqual(hi.logs, hr.logs);
  assert.deepEqual(hr.logs, hb.logs);
  const pi = M.acceptedPoints(priceT, hi.logs);
  assert.ok(pi.length > 10, "the pairs decode to accepted points");
  assert.deepEqual(pi, M.acceptedPoints(priceT, hr.logs));
  assert.deepEqual(pi, M.acceptedPoints(priceT, hb.logs));
  // One source's history refreshed from another keeps each log once (the keys agree whatever the source's hex case).
  assert.equal(new Set(hb.logs.map((l) => `${l.transactionHash}:${l.logIndex}`)).size, hb.logs.length);
  assert.ok(hb.logs.every((l) => l.transactionHash === l.transactionHash.toLowerCase()));
});

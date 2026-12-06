// imdusd.com/deposits in a real browser, against the BUILT launch export (run `npm run build:launch` first) with the
// history index and Ethereum stubbed, so it is deterministic and offline: the run gate (nothing but the prompt until
// Enter, Space or a tap; the INFER mark, the one link, is not a run), the terminal sequence (waits with a spinner for slow data,
// prints errors with a retry), and that a run stays run. `npm run test:deposits`.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { chromium } from "playwright";
import { decodeFunctionData, encodeFunctionResult, parseAbi, toEventSelector } from "viem";

const dist = resolve(import.meta.dirname, "../../dist-public");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const VAULT = "0x0b69f8da8d8ce521d74ea69a7a3475b77302ef82";
const S = 10n ** 24n;
const THROUGH = 26_200_000;
const HEAD = THROUGH + 30;
const T0 = 1_791_700_000;
const w = (n) => BigInt(n).toString(16).padStart(64, "0");
const lock = (block, amount, i) => ({
  address: VAULT,
  blockNumber: `0x${block.toString(16)}`,
  blockTimestamp: `0x${(T0 + (block - 26_166_417) * 12).toString(16)}`,
  transactionHash: `0x${w(1000 + i)}`,
  logIndex: "0x1",
  topics: [toEventSelector("Lock(address,uint256)"), `0x${w(7)}`],
  data: `0x${w(amount)}`,
  removed: false,
});
const LOGS = [lock(26_170_000, 10n * S, 1), lock(26_190_000, 5n * S, 2)];
const ABI = parseAbi([
  "function aggregate3((address target, bool allowFailure, bytes callData)[] calls) payable returns ((bool success, bytes returnData)[] returnData)",
  "function balanceOf(address) view returns (uint256)",
  "function convertToAssets(uint256) view returns (uint256)",
  "function getBlockNumber() view returns (uint256)",
  "function getCurrentBlockTimestamp() view returns (uint256)",
]);
const answer = (data) => {
  const { functionName, args } = decodeFunctionData({ abi: ABI, data });
  if (functionName === "aggregate3")
    return encodeFunctionResult({ abi: ABI, functionName, result: args[0].map((c) => ({ success: true, returnData: answer(c.callData) })) });
  const value = { balanceOf: 15n * S, convertToAssets: 8n * 10n ** 18n, getBlockNumber: BigInt(HEAD), getCurrentBlockTimestamp: BigInt(T0 + 400_000) }[functionName];
  return encodeFunctionResult({ abi: ABI, functionName, result: value });
};

let server, port, browser;
before(async () => {
  server = createServer(async (req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p === "/deposits") p = "/deposits.html";
    try {
      const body = await readFile(resolve(dist, `.${p}`));
      res.writeHead(200, { "content-type": TYPES[extname(p)] ?? "application/octet-stream" }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  }).listen(0);
  port = server.address().port;
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  server?.close();
});

/** A page with the index and RPCs stubbed. `chain`: "ok" | "down"; `slowMs` delays the index. */
async function open({ chain = "ok", slowMs = 0, reducedMotion = "no-preference", viewport = { width: 600, height: 400 } } = {}) {
  const page = await browser.newPage({ viewport, reducedMotion });
  const state = { chain };
  await page.route("https://imdusd.com/api/v1/**", async (r) => {
    if (slowMs) await new Promise((go) => setTimeout(go, slowMs));
    const url = new URL(r.request().url());
    if (url.pathname === "/api/v1/meta")
      return r.fulfill({ json: { chainId: 1, through: THROUGH, unverified: false, floor: 26_165_887, addresses: { vault: VAULT } } });
    const from = Number(url.searchParams.get("fromBlock"));
    const to = Number(url.searchParams.get("toBlock"));
    const logs = LOGS.filter((l) => Number(l.blockNumber) >= from && Number(l.blockNumber) <= to);
    return r.fulfill({ json: { chainId: 1, through: THROUGH, unverified: false, next: null, logs } });
  });
  await page.route(/^https:\/\/(?!imdusd\.com\/)/, async (r) => {
    if (r.request().method() !== "POST") return r.abort();
    if (state.chain === "down") return r.fulfill({ status: 503, body: "down" });
    const call = r.request().postDataJSON();
    const one = (c) => {
      if (c.method === "eth_call") return { jsonrpc: "2.0", id: c.id, result: answer(c.params[0].data) };
      if (c.method === "eth_chainId") return { jsonrpc: "2.0", id: c.id, result: "0x1" };
      if (c.method === "eth_blockNumber") return { jsonrpc: "2.0", id: c.id, result: `0x${HEAD.toString(16)}` };
      return { jsonrpc: "2.0", id: c.id, error: { code: -32601, message: "unsupported" } };
    };
    return r.fulfill({ json: Array.isArray(call) ? call.map(one) : one(call) });
  });
  await page.goto(`http://127.0.0.1:${port}/deposits`);
  await page.waitForSelector(".cc-prompt");
  return { page, state };
}
const revealed = (page) => page.waitForSelector(".cc-result .cc-plot svg", { timeout: 15_000 });

test("before it runs, the card is only the mark and the prompt", async () => {
  const { page } = await open();
  await page.waitForTimeout(1200); // the data is in by now; it must still not show
  for (const sel of [".cc-big", ".cc-plot", ".cc-ranges", ".cc-foot", ".cc-out", ".cc-hint", ".cc-result"])
    assert.equal(await page.locator(sel).count(), 0, `${sel} is visible before the run`);
  const prompt = page.getByRole("button", { name: "Run vault.collateral" });
  assert.equal(await prompt.innerText(), "$ vault.collateral --token sIMD --since launch");
  assert.equal(await page.locator(".cc-cur").count(), 1);
  assert.ok(await page.locator(".cc-mark").isVisible());
  assert.equal(await page.locator("button").count(), 0, "no other control before the run");
  assert.doesNotMatch(await page.locator(".cc").innerText(), /15|press enter/i);
  // The one link, the INFER mark: same tab on a direct visit (no target), and its click is not a run.
  const links = page.locator("a");
  assert.equal(await links.count(), 1);
  assert.equal(await links.first().getAttribute("href"), "https://imdusd.com/stats/");
  assert.equal(await links.first().getAttribute("target"), null);
  await page.route("https://imdusd.com/stats/", (r) => r.fulfill({ contentType: "text/html", body: "stats" }));
  await Promise.all([page.waitForURL("https://imdusd.com/stats/"), links.first().click()]);
  await page.close();
});

test("Enter runs it: the output lines, then the readout and chart", async () => {
  const { page } = await open();
  await page.waitForTimeout(800);
  await page.keyboard.press("Enter");
  await page.waitForSelector(".cc-out");
  assert.match(await page.locator(".cc-out").innerText(), /reading vault 0x0b69…EF82/);
  await revealed(page);
  assert.match(await page.locator(".cc-big").innerText(), /^15/);
  assert.equal(await page.locator(".cc-cur").count(), 0);
  assert.equal(await page.locator("a").count(), 1, "the INFER mark is the only link after the run too");
  // It stays run: a range change never brings the gate back.
  await page.getByRole("button", { name: "30D" }).click();
  await page.getByRole("button", { name: "ALL" }).click();
  assert.equal(await page.locator(".cc-result").count(), 1);
  assert.equal(await page.locator(".cc-out").count(), 0);
  await page.close();
});

test("a tap anywhere on the terminal runs it, and slow data waits behind a spinner", async () => {
  const { page } = await open({ slowMs: 1500, viewport: { width: 390, height: 700 } });
  await page.mouse.click(195, 450);
  await page.waitForSelector(".cc-out .cc-spin");
  assert.equal(await page.locator(".cc-result").count(), 0);
  await revealed(page);
  await page.close();
});

test("Space on the focused prompt runs it; under reduced motion the reveal is immediate", async () => {
  const { page } = await open({ reducedMotion: "reduce" });
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: "Run vault.collateral" }).focus();
  await page.keyboard.press(" ");
  await page.waitForSelector(".cc-result", { timeout: 200 });
  await page.close();
});

test("an error prints as a terminal line with a retry, and running again retries", async () => {
  const { page, state } = await open({ chain: "down" });
  await page.waitForTimeout(800);
  await page.keyboard.press("Enter");
  await page.waitForSelector(".cc-out .cc-err");
  const out = await page.locator(".cc-out").innerText();
  assert.match(out, /error: couldn't reach Ethereum/);
  assert.match(out, /press enter ↵ or tap to retry/);
  assert.equal(await page.locator(".cc-result").count(), 0);
  state.chain = "ok";
  await page.keyboard.press("Enter");
  await revealed(page);
  await page.close();
});

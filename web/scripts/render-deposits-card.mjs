// Renders share/deposits-card.png, the still an X player card shows before play: the built /deposits page at the
// player's 600 × 400, at 2×, with the live chart (read from the public history index and public RPCs, as the page
// does off imdusd.com) and the figures that move replaced or hidden (the amount reads LIVE; its IMD value, the
// change and the block go), so the still never states a number that has since changed. Run after `npm run build:launch`, then build again so the new
// still is emitted as /deposits-card.png.
import { chromium } from "../node_modules/playwright/index.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";

const dist = resolve(import.meta.dirname, "../../dist-public");
const out = resolve(import.meta.dirname, "../share/deposits-card.png");
const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".mp3": "audio/mpeg",
  ".json": "application/json",
};
const server = createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (path === "/deposits") path = "/deposits.html";
  try {
    const body = await readFile(resolve(dist, `.${path}`));
    res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(0);
const port = server.address().port;

const browser = await chromium.launch({ args: ["--no-sandbox", "--use-angle=swiftshader"] });
const page = await browser.newPage({ viewport: { width: 600, height: 400 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
await page.goto(`http://127.0.0.1:${port}/deposits`, { waitUntil: "networkidle" });
await page.waitForSelector(".cc-plot svg", { timeout: 60_000 });
// The figures that move give way to what the card is: the big number becomes "LIVE", the stats and block go.
await page.evaluate(() => {
  const big = document.querySelector(".cc-big");
  if (big?.firstChild) big.firstChild.nodeValue = "LIVE";
  const small = big?.querySelector("small");
  if (small) small.textContent = "sIMD deposited in the imdUSD v1 vault";
});
await page.addStyleTag({ content: ".cc-stat, .cc-foot span { visibility: hidden; } .cc-stat { display: none; }" });
await page.waitForTimeout(500);
await page.screenshot({ path: out });
await browser.close();
server.close();
console.log(`render-deposits-card: wrote ${out}`);

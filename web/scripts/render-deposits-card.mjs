// Renders share/deposits-card.png, the still an X player card shows before play: the built /deposits page at the
// player's 600 × 400, at 2×, before it has run, exactly what a viewer sees first: the INFER mark, the sound toggle
// and the prompt with its gold cursor (held lit: reduced motion stops the blink and keeps the dust still), so the
// still never states a number. Run after `npm run build:launch`, then build again so the new still is emitted as
// /deposits-card.png.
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
// The prompt screen shows no data: the page's background reads are refused, so the still never waits on them.
await page.route(/^https:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
await page.goto(`http://127.0.0.1:${port}/deposits`, { waitUntil: "networkidle" });
await page.waitForSelector(".cc-idle .cc-prompt .cc-cur");
await page.evaluate(() => (document.activeElement)?.blur?.());
await page.waitForTimeout(800);
await page.screenshot({ path: out });
await browser.close();
server.close();
console.log(`render-deposits-card: wrote ${out}`);

// Draws a post's social card (1200 x 630, the summary_large_image shape) to content/blog/<slug>.png, from its front
// matter: cardTitle (or title), cardKicker, cardFacts ("figure|label; figure|label", up to three) and the post's own
// plate. blog-pages.mjs publishes it as /<slug>/card.png; a post without one uses the site's share.png.
// The bottom edge carries no text: X lays the site's name over the lower left of the picture.
//   node scripts/blog-cards.mjs <slug>
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { readPosts, escapeHtml, plate } from "./blog-pages.mjs";

const contentDir = resolve(import.meta.dirname, "../content/blog");
const slug = process.argv[2];
const post = readPosts(contentDir).find((p) => p.slug === slug);
if (!post) throw Error(`no post "${slug}"`);
const { meta } = post;
const facts = (meta.cardFacts ?? "").split(";").map((f) => f.split("|").map((s) => s.trim())).filter((f) => f.length === 2);
if (facts.length > 3) throw Error("cardFacts: three at most");
const rects = readFileSync(resolve(import.meta.dirname, "../public/favicon.svg"), "utf8").match(/<g style="fill:var\(--text\)">(.*?)<\/g>/)[1];

const html = `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;position:relative;overflow:hidden;background:#f7f5ef;color:#16202e;font-family:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;padding:58px 72px}
.brand{display:flex;align-items:center;gap:16px;font-size:34px;font-weight:600}
.brand span{color:#5a6472;font-weight:400}
h1{font-size:88px;line-height:1.02;letter-spacing:-.015em;font-weight:600;margin-top:44px;max-width:900px}
.facts{display:flex;gap:28px;margin-top:46px}
.fact{flex:1;background:#fffdf8;border:2px solid #d8d3c7;border-radius:14px;padding:22px 26px 24px}
.fact b{display:block;font-size:54px;line-height:1.1;letter-spacing:-.01em;white-space:nowrap}
.fact i{display:block;font-style:normal;font-size:27px;color:#5a6472;margin-top:6px;white-space:nowrap}
.fact:nth-child(2){border-color:#2f5d50}.fact:nth-child(2) b{color:#2f5d50}
.plate{position:absolute;right:-70px;top:-90px;color:#2f5d50;opacity:.55}
</style><body>${plate(slug, { size: 430 })}
<div class="brand"><svg viewBox="3 3 11 10" width="46" height="42" shape-rendering="crispEdges"><g fill="#16202e">${rects}</g></svg>imdUSD${meta.cardKicker ? `<span>${escapeHtml(meta.cardKicker)}</span>` : ""}</div>
<h1>${escapeHtml(meta.cardTitle || meta.title)}</h1>
<div class="facts">${facts.map(([n, l]) => `<div class="fact"><b>${escapeHtml(n)}</b><i>${escapeHtml(l)}</i></div>`).join("")}</div></body>`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html);
const spill = await page.evaluate(() => [...document.querySelectorAll(".fact")].some((f) => f.scrollWidth > f.clientWidth) || document.querySelector(".facts").getBoundingClientRect().bottom > 570);
await page.screenshot({ path: resolve(contentDir, `${slug}.png`) });
await browser.close();
if (spill) throw Error("the card's text does not fit: shorten cardTitle or cardFacts");
console.log(`content/blog/${slug}.png`);

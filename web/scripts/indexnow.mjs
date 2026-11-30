// Tells IndexNow search engines (Bing, Yandex, Seznam, Naver and the others; not Google) which pages of a
// site changed, right after it deploys. Google reads the sitemap as before.
//
//   node scripts/indexnow.mjs https://imdusd.com          pages changed in the last 3 days, and pages with no date
//   node scripts/indexnow.mjs https://imdusd.com --all    every page in the sitemap (first run, or after a big change)
//
// It reads the LIVE sitemap and key file, so it runs after `wrangler deploy`, and it checks the key file is
// served first: without it every engine refuses the submission. Exits 1 when the submission was not accepted.
import { INDEXNOW_KEY } from "./seo.mjs";

const site = process.argv[2]?.replace(/\/$/, "");
if (!site || !/^https:\/\/([a-z0-9-]+\.)*imdusd\.com$/.test(site)) {
  console.error("usage: node scripts/indexnow.mjs https://<site>.imdusd.com [--all]");
  process.exit(2);
}
const all = process.argv.includes("--all");
const DAYS = 3;
const fail = (m) => {
  console.error(`indexnow ${site}: ${m}`);
  process.exit(1);
};
const get = async (url) => {
  const r = await fetch(url, { headers: { "cache-control": "no-cache" } });
  if (!r.ok) fail(`${url} returned ${r.status}`);
  return r.text();
};

const keyLocation = `${site}/${INDEXNOW_KEY}.txt`;
if ((await get(keyLocation)).trim() !== INDEXNOW_KEY) fail(`${keyLocation} does not hold the key`);

const since = new Date(Date.now() - DAYS * 86_400_000).toISOString().slice(0, 10);
const entries = [...(await get(`${site}/sitemap.xml`)).matchAll(/<url>([\s\S]*?)<\/url>/g)].map(([, u]) => ({
  loc: u.match(/<loc>([^<]+)<\/loc>/)?.[1],
  day: u.match(/<lastmod>([^<]+)<\/lastmod>/)?.[1]?.slice(0, 10),
}));
const host = new URL(site).host;
const urlList = entries
  .filter((e) => e.loc && new URL(e.loc).host === host)
  .filter((e) => all || !e.day || e.day >= since)
  .map((e) => e.loc);
if (!urlList.length) {
  console.log(`indexnow ${site}: nothing changed since ${since}; nothing sent (--all sends every page)`);
  process.exit(0);
}

const r = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "content-type": "application/json; charset=utf-8" },
  body: JSON.stringify({ host, key: INDEXNOW_KEY, keyLocation, urlList }),
});
// 200: accepted. 202: accepted, key still being checked (normal for a new key).
if (r.status !== 200 && r.status !== 202) fail(`IndexNow answered ${r.status} ${(await r.text()).slice(0, 300)}`);
console.log(`indexnow ${site}: ${r.status}, ${urlList.length} of ${entries.length} pages sent${all ? " (--all)" : ""}`);

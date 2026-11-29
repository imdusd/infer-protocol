// Agent discovery on imdusd.com (worker/discovery.js): the homepage's Link header (RFC 8288), the API catalog
// (RFC 9727) and the history API's OpenAPI description.
import { test } from "node:test";
import assert from "node:assert/strict";
import site from "../worker/index.js";
import { OPENAPI, API_CATALOG } from "../worker/discovery.js";
import { MAX_SPAN, MAX_ROWS } from "../worker/history-api.js";

const env = {
  ASSETS: {
    fetch: async (req) => {
      const p = new URL(req.url).pathname;
      if (p === "/") return new Response("<!doctype html>", { headers: { "Content-Type": "text/html" } });
      if (p === "/llms.txt") return new Response("# imdUSD\n", { headers: { "Content-Type": "text/plain" } });
      return new Response("not found", { status: 404, headers: { "Content-Type": "text/html" } });
    },
  },
};
const get = (path, headers = {}, method = "GET") => site.fetch(new Request(`https://imdusd.com${path}`, { method, headers }), env);
const rels = (link) => [...link.matchAll(/<([^>]+)>;\s*rel="([^"]+)"/g)].map((m) => [m[2], m[1]]);

test("the homepage carries Link headers with the registered relations", async () => {
  const res = await get("/");
  const links = Object.fromEntries(rels(res.headers.get("link")));
  assert.deepEqual(Object.keys(links).sort(), ["api-catalog", "describedby", "service-desc", "service-doc"]);
  assert.equal(links["api-catalog"], "/.well-known/api-catalog");
  assert.equal(links["service-desc"], "/api/openapi.json");
});

test("the homepage as Markdown keeps its Link header", async () => {
  const res = await get("/", { accept: "text/markdown" });
  assert.equal(res.headers.get("content-type"), "text/markdown; charset=utf-8");
  assert.match(res.headers.get("link"), /rel="api-catalog"/);
});

test("other pages get no homepage Link header", async () => {
  assert.equal((await get("/nowhere/")).headers.get("link"), null);
});

test("/.well-known/api-catalog is a linkset naming itself", async () => {
  const res = await get("/.well-known/api-catalog");
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "application/linkset+json; charset=utf-8");
  assert.match(res.headers.get("link"), /<\/\.well-known\/api-catalog>; rel="api-catalog"/);
  const body = await res.json();
  assert.deepEqual(body, API_CATALOG);
  assert.equal(body.linkset[0].anchor, "https://imdusd.com/api/v1/");
  assert.equal(body.linkset[0]["service-desc"][0].href, "https://imdusd.com/api/openapi.json");
  assert.equal(body.linkset[0]["service-doc"][0].href, "https://imdusd.com/docs/reference/history-api/");
  assert.equal(body.linkset[0].status[0].href, "https://imdusd.com/api/v1/meta");
});

test("/api/openapi.json describes the two routes the history API serves, with its real limits", async () => {
  const res = await get("/api/openapi.json");
  assert.equal(res.headers.get("content-type"), "application/vnd.oai.openapi+json; charset=utf-8");
  const spec = await res.json();
  assert.equal(spec.openapi, "3.1.0");
  assert.equal(spec.servers[0].url, "https://imdusd.com/api/v1");
  assert.deepEqual(Object.keys(spec.paths).sort(), ["/logs", "/meta"]);
  const params = spec.paths["/logs"].get.parameters.map((p) => p.name).sort();
  assert.deepEqual(params, ["address", "after", "fromBlock", "toBlock", "topic0", "topic1"]);
  assert.match(OPENAPI.paths["/logs"].get.summary, new RegExp(`${MAX_SPAN} blocks, ${MAX_ROWS} logs`));
});

test("HEAD on the catalog has headers and no body; POST is not served by discovery", async () => {
  const head = await get("/.well-known/api-catalog", {}, "HEAD");
  assert.equal(head.headers.get("content-type"), "application/linkset+json; charset=utf-8");
  assert.equal(await head.text(), "");
  assert.equal((await get("/.well-known/api-catalog", {}, "POST")).status, 404);
});

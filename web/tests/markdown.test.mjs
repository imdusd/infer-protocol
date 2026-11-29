// Markdown for agents (worker/markdown.js): Accept: text/markdown gets a page's index.md (or a home page's
// llms.txt) as text/markdown; every other request, and a page with no Markdown, gets the HTML with Vary: Accept.
import { test } from "node:test";
import assert from "node:assert/strict";
import { wantsMarkdown, markdownPath, SEARCH_FRONT_MATTER } from "../worker/markdown.js";
import site from "../worker/index.js";
import sub from "../worker/infer.js";

const FILES = {
  "/": ["<!doctype html><title>home</title>", "text/html"],
  "/llms.txt": ["# imdUSD\n\n> The protocol.\n", "text/plain"],
  "/docs/overview/faq/": ["<!doctype html><title>faq</title>", "text/html"],
  "/docs/overview/faq/index.md": ["# Questions and answers\n\nAnswers.\n", "text/markdown"],
  "/stats/": ["<!doctype html><title>stats</title>", "text/html"],
  "/assets/app.js": ["console.log(1)", "text/javascript"],
};
const env = (files = FILES) => ({
  ASSETS: {
    fetch: async (req) => {
      const f = files[new URL(req.url).pathname];
      return f
        ? new Response(f[0], { headers: { "Content-Type": f[1], "X-Content-Type-Options": "nosniff" } })
        : new Response("not found", { status: 404, headers: { "Content-Type": "text/html" } });
    },
  },
});
const req = (path, accept, host = "https://imdusd.com", method = "GET") =>
  new Request(`${host}${path}`, { method, headers: accept ? { accept } : {} });

test("only an Accept that names text/markdown above q=0 asks for Markdown", () => {
  assert.equal(wantsMarkdown(req("/", "text/markdown")), true);
  assert.equal(wantsMarkdown(req("/", "text/markdown;q=0.9, text/html;q=0.8")), true);
  assert.equal(wantsMarkdown(req("/", "text/html, text/markdown; q=0")), false);
  assert.equal(wantsMarkdown(req("/", "text/html,application/xhtml+xml,*/*;q=0.8")), false);
  assert.equal(wantsMarkdown(req("/", "")), false);
  assert.equal(wantsMarkdown(req("/", "text/markdown", undefined, "POST")), false);
});

test("a page maps to its index.md, a home page to llms.txt, a file to nothing", () => {
  assert.equal(markdownPath("/"), "/llms.txt");
  assert.equal(markdownPath("/docs/", { "/docs/": "/llms.txt" }), "/llms.txt");
  assert.equal(markdownPath("/docs/overview/faq/"), "/docs/overview/faq/index.md");
  assert.equal(markdownPath("/docs/overview/faq"), null);
  assert.equal(markdownPath("/assets/app.js"), null);
});

test("imdusd.com: a docs page asked for as Markdown is its index.md, as text/markdown", async () => {
  const res = await site.fetch(req("/docs/overview/faq/", "text/markdown"), env());
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "text/markdown; charset=utf-8");
  assert.equal(res.headers.get("vary"), "Accept");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  const body = await res.text();
  assert.equal(body, SEARCH_FRONT_MATTER + FILES["/docs/overview/faq/index.md"][0]);
  assert.match(body, /^---\nagent:\n[\s\S]*endpoint: "https:\/\/imdusd\.com\/\.well-known\/search\?q=\{query\}"/);
  assert.equal(res.headers.get("x-markdown-tokens"), String(Math.ceil(body.length / 4)));
});

test("imdusd.com: the home page and the docs index as Markdown are llms.txt", async () => {
  for (const path of ["/", "/docs/"]) {
    const res = await site.fetch(req(path, "text/markdown"), env());
    assert.equal(res.headers.get("content-type"), "text/markdown; charset=utf-8");
    assert.equal(await res.text(), SEARCH_FRONT_MATTER + FILES["/llms.txt"][0]);
  }
});

test("imdusd.com: a browser gets the HTML, marked Vary: Accept", async () => {
  const res = await site.fetch(req("/docs/overview/faq/", "text/html,*/*;q=0.8"), env());
  assert.equal(res.headers.get("content-type"), "text/html");
  assert.equal(res.headers.get("vary"), "Accept");
  assert.match(await res.text(), /<title>faq/);
});

test("a page with no Markdown version gets its HTML even when Markdown is asked for", async () => {
  const res = await site.fetch(req("/stats/", "text/markdown"), env());
  assert.equal(res.headers.get("content-type"), "text/html");
  assert.match(await res.text(), /<title>stats/);
});

test("HEAD for Markdown has the headers and no body", async () => {
  const res = await site.fetch(req("/docs/overview/faq/", "text/markdown", undefined, "HEAD"), env());
  assert.equal(res.headers.get("content-type"), "text/markdown; charset=utf-8");
  assert.equal(await res.text(), "");
});

test("files are untouched: no Markdown and no added Vary", async () => {
  const res = await site.fetch(req("/assets/app.js", "text/markdown"), env());
  assert.equal(res.headers.get("content-type"), "text/javascript");
  assert.equal(res.headers.get("vary"), null);
});

test("subdomains: the home page as Markdown is llms.txt; a site without one gets its HTML", async () => {
  const res = await sub.fetch(req("/", "text/markdown", "https://blog.imdusd.com"), env());
  assert.equal(res.headers.get("content-type"), "text/markdown; charset=utf-8");
  const { "/llms.txt": _, ...noLlms } = FILES;
  const paper = await sub.fetch(req("/", "text/markdown", "https://whitepaper.imdusd.com"), env(noLlms));
  assert.equal(paper.headers.get("content-type"), "text/html");
});

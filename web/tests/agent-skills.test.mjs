// Agent Skills discovery on imdusd.com (worker/agent-skills.js, Agent Skills Discovery RFC v0.2.0).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import site from "../worker/index.js";
import { SKILL_NAMES } from "../worker/agent-skills.js";

const env = { ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } };
const get = (path, method = "GET") => site.fetch(new Request(`https://imdusd.com${path}`, { method }), env);

test("the index follows the v0.2.0 schema and lists every skill", async () => {
  const res = await get("/.well-known/agent-skills/index.json");
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "application/json; charset=utf-8");
  const index = await res.json();
  assert.equal(index.$schema, "https://schemas.agentskills.io/discovery/0.2.0/schema.json");
  assert.deepEqual(index.skills.map((s) => s.name), SKILL_NAMES);
  for (const s of index.skills) {
    assert.match(s.name, /^[a-z0-9-]+$/);
    assert.equal(s.type, "skill-md");
    assert.ok(s.description.length > 40);
    assert.equal(s.url, `/.well-known/agent-skills/${s.name}/SKILL.md`);
    assert.match(s.digest, /^sha256:[0-9a-f]{64}$/);
  }
});

test("each SKILL.md is served as Markdown and matches its digest byte for byte", async () => {
  const { skills } = await (await get("/.well-known/agent-skills/index.json")).json();
  for (const s of skills) {
    const res = await get(s.url);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "text/markdown; charset=utf-8");
    const text = await res.text();
    assert.equal(`sha256:${createHash("sha256").update(text).digest("hex")}`, s.digest);
    assert.match(text, new RegExp(`^---\\nname: ${s.name}\\ndescription: .+\\n---\\n`));
  }
});

test("every imdusd.com link a skill names is a route the site serves", async () => {
  const { skills } = await (await get("/.well-known/agent-skills/index.json")).json();
  const links = new Set();
  for (const s of skills) for (const m of (await (await get(s.url)).text()).matchAll(/https:\/\/imdusd\.com(\/[a-z0-9./_-]*)/gi)) links.add(m[1].replace(/\.$/, ""));
  const known = /^\/(llms\.txt|llms-full\.txt|stats\/|api\/v1(\/meta|\/logs)?|api\/openapi\.json|abi\/|\.well-known\/search|docs\/(overview|economics|reference)\/[a-z-]+\/)$/;
  for (const l of links) assert.match(l, known, `unexpected link ${l}`);
});

test("unknown paths under the prefix are 404, HEAD has no body", async () => {
  assert.equal((await get("/.well-known/agent-skills/nope/SKILL.md")).status, 404);
  const head = await get("/.well-known/agent-skills/index.json", "HEAD");
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");
});

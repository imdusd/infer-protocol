// imdusd.com's Worker. Cloudflare serves every file straight from its cache without invoking it, except /rpc
// /swap/* and /api/v1/* (run_worker_first in wrangler.jsonc): the terminal's own Ethereum RPC (worker/rpc.js), cached per block,
// keyed upstreams, an allowlist of the deployment's contracts, plus the event logs its loan book reads. The home page
// and the docs run it too, so a request asking for text/markdown gets Markdown (worker/markdown.js) and the home page
// carries its Link header; so do /.well-known/api-catalog and /api/openapi.json (worker/discovery.js).
//
// The redirects below are now the zone's "Always Use HTTPS" setting and a www -> imdusd.com Redirect Rule, so
// they never run for pages. Kept as the fallback if those are ever switched off: set run_worker_first back to
// true in wrangler.jsonc and this restores them.
import { handleRpc } from "./rpc.js";
import { handleSwap } from "./swap.js";
import { handleHistoryApi } from "./history-api.js";
import { markdownResponse, varyOnAccept } from "./markdown.js";
import { discoveryResponse, withHomeLinks } from "./discovery.js";
import { agentSkillsResponse } from "./agent-skills.js";
import { frameable, IMDUSD_FRAMEABLE } from "./frame.js";

const HOST = "imdusd.com";
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // One host for crawlers and caches: www. and plain http both land on https://imdusd.com.
    if (url.protocol === "http:" || url.hostname === `www.${HOST}`) {
      url.protocol = "https:";
      if (url.hostname === `www.${HOST}`) url.hostname = HOST;
      return Response.redirect(url.toString(), 301);
    }
    // /deposits, an X player card: the one page here X may frame (worker/frame.js).
    if (IMDUSD_FRAMEABLE.has(url.pathname)) {
      const response = await env.ASSETS.fetch(request);
      return response.ok ? frameable(response) : response;
    }
    // Discovery for agents (worker/discovery.js): the API catalog and the history API's OpenAPI description.
    const discovery = discoveryResponse(request, url.pathname);
    if (discovery) return discovery;
    // Agent Skills (worker/agent-skills.js): /.well-known/agent-skills/index.json and each SKILL.md.
    const skills = await agentSkillsResponse(request, url.pathname);
    if (skills) return skills;
    // The Trade tab's 0x quotes (worker/swap.js): the key stays here, the fee is set here.
    if (url.pathname.startsWith("/swap/")) return handleSwap(request, env);
    // The public history index (worker/history-api.js): read-only, the PUBLIC_DB binding only.
    if (url.pathname.startsWith("/api/v1/")) return handleHistoryApi(request, env);
    // Only a build that ships rpc-allow.json (the launch build, with the terminal) serves it; otherwise 404.
    if (url.pathname === "/rpc") return handleRpc(request, env, { waitUntil: ctx?.waitUntil?.bind(ctx) }, { logs: true, pages: "the imdUSD terminal" });
    // Pages as Markdown for agents that ask for it (worker/markdown.js); the home page and the docs index
    // answer with llms.txt, which describes them both.
    const markdown = await markdownResponse(request, env, { homes: { "/": "/llms.txt", "/docs/": "/llms.txt" } });
    const response = markdown ?? varyOnAccept(await env.ASSETS.fetch(request));
    // The homepage names the site's machine-readable resources in a Link header (RFC 8288).
    return url.pathname === "/" && response.ok ? withHomeLinks(response) : response;
  },
};

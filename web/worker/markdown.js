// Markdown for agents: a request whose Accept header names text/markdown gets the page as Markdown, from a file
// the build writes next to it (<page>/index.md), with Content-Type text/markdown. A site's home page answers
// with its llms.txt, which is already Markdown about the whole site. A page with no Markdown version, and every
// request that does not ask for Markdown, gets the HTML as before. Shared by imdusd.com and the subdomains.
// (Cloudflare's own "Markdown for Agents" does this by converting the HTML, but needs a paid plan.)

/**
 * YAML front matter naming the site's search endpoint (Cloudflare's Search for Agents, which indexes imdusd.com and
 * answers on every host in the zone). Cloudflare adds the same as <meta> tags to HTML; Markdown served by this
 * Worker carries it here, as https://isitagentready.com's search-for-agents check reads it.
 */
export const SEARCH_FRONT_MATTER =
  "---\n" +
  "agent:\n" +
  '  instructions: "Use this search API to find relevant content across this site with keywords or natural-language queries, instead of crawling individual pages. Results are returned in Markdown."\n' +
  '  endpoint: "https://imdusd.com/.well-known/search?q={query}"\n' +
  '  method: "GET"\n' +
  '  documentation: "https://developers.cloudflare.com/ai-search/how-to/search-for-agents/"\n' +
  "---\n\n";

/** True when the request asks for Markdown: text/markdown in Accept with a quality above zero. */
export function wantsMarkdown(request) {
  if (request.method !== "GET" && request.method !== "HEAD") return false;
  return (request.headers.get("accept") ?? "").split(",").some((part) => {
    const [type, ...params] = part.trim().toLowerCase().split(";").map((s) => s.trim());
    if (type !== "text/markdown") return false;
    const q = params.find((p) => p.startsWith("q="));
    return !q || Number(q.slice(2)) > 0;
  });
}

/**
 * The asset holding a page's Markdown, or null for a path that is not a page (a file, or no trailing slash).
 * `homes` maps index pages to the llms.txt that describes them.
 */
export function markdownPath(pathname, homes = { "/": "/llms.txt" }) {
  if (Object.hasOwn(homes, pathname)) return homes[pathname];
  if (!pathname.endsWith("/")) return null; // a file, or a page the asset server will redirect to its slash form
  return `${pathname}index.md`;
}

/**
 * The page as Markdown, or null when there is none (the caller then serves the HTML). The estimate in
 * x-markdown-tokens is the length divided by four, the usual rough count for English text.
 */
export async function markdownResponse(request, env, { homes } = {}) {
  if (!wantsMarkdown(request)) return null;
  const url = new URL(request.url);
  const path = markdownPath(url.pathname, homes);
  if (!path) return null;
  const asset = await env.ASSETS.fetch(new Request(new URL(path, url), { method: "GET" }));
  if (!asset.ok) return null;
  const source = await asset.text();
  const text = source.startsWith("---\n") ? source : SEARCH_FRONT_MATTER + source;
  const headers = new Headers(asset.headers);
  headers.set("Content-Type", "text/markdown; charset=utf-8");
  headers.set("Vary", "Accept");
  headers.set("x-markdown-tokens", String(Math.ceil(text.length / 4)));
  headers.delete("Content-Length");
  return new Response(request.method === "HEAD" ? null : text, { status: 200, headers });
}

/** An HTML response from a page that also has a Markdown form: caches must keep the two apart. */
export function varyOnAccept(response) {
  if (!(response.headers.get("Content-Type") ?? "").startsWith("text/html")) return response;
  const headers = new Headers(response.headers);
  const vary = headers.get("Vary");
  const listed = (vary ?? "").split(",").some((v) => v.trim().toLowerCase() === "accept");
  if (!listed) headers.set("Vary", vary ? `${vary}, Accept` : "Accept");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

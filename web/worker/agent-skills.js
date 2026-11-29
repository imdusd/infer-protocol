// Agent Skills for imdusd.com (Agent Skills Discovery RFC v0.2.0): /.well-known/agent-skills/index.json lists them,
// each a SKILL.md served beside it with its sha256 digest in the index. The skills point at live sources (the docs,
// the history API, the chain) rather than copying addresses or figures that could go stale.

const SITE = "https://imdusd.com";

const skill = (name, description, body) =>
  `---\nname: ${name}\ndescription: ${description}\n---\n\n${body.trim()}\n`;

const SKILLS = [
  {
    name: "imdusd-find-answers",
    description:
      "Answer questions about imdUSD, the dollar stablecoin borrowed against staked IMD on Ethereum, from its own documentation. Use before guessing at how imdUSD works, what backs it, how its price oracle works or what its risks are.",
    body: `
# Find answers about imdUSD

imdUSD's documentation is written to be read by agents. Prefer it to memory: the protocol is live and its figures move.

## Steps

1. **Search the site.** \`GET ${SITE}/.well-known/search?q=<your question, URL-encoded>\` returns the most relevant
   passages from the docs as Markdown, each under the URL it came from. Natural-language questions work.
2. **Read the page.** Request any page it names with \`Accept: text/markdown\` to get the whole page as Markdown
   (docs pages and blog posts have one; others return HTML).
3. **Start points when search is not enough:**
   - ${SITE}/llms.txt: every docs page with a one-line summary.
   - ${SITE}/llms-full.txt: every docs page in one Markdown file.
   - ${SITE}/docs/overview/faq/: short answers with links to the detail.
   - ${SITE}/docs/economics/risks-and-open-questions/: what can go wrong and what is unproven.

## Rules

- Cite the page URL you used.
- Live figures (supply, positions, prices) are not in the docs. Read them from ${SITE}/stats/ or the chain, or use the
  \`imdusd-history-api\` skill for past events.
- imdUSD is not imUSD or iUSD. The token address is on ${SITE}/docs/reference/contracts-and-addresses/.
`,
  },
  {
    name: "imdusd-history-api",
    description:
      "Read imdUSD's on-chain event history (vault, price feeds, token, Treasury, peg pool) as JSON from its public API instead of scanning Ethereum logs. Use for questions about price updates, liquidations, transfers or anything since launch.",
    body: `
# Read imdUSD's history from the public API

\`${SITE}/api/v1\` serves the raw event logs of imdUSD's contracts on Ethereum mainnet, shaped like \`eth_getLogs\`
results. No key; CORS is open. Full reference: ${SITE}/docs/reference/history-api/ (OpenAPI:
${SITE}/api/openapi.json).

## Steps

1. \`GET ${SITE}/api/v1/meta\`. Read \`addresses\` (the indexed contracts by name), \`through\` (the last block
   indexed), \`unverified\` and \`limits\`.
2. **If \`unverified\` is true, stop trusting the index** for the ranges in \`unverifiedWindows\`: read those from an
   Ethereum RPC instead.
3. \`GET ${SITE}/api/v1/logs?address=<addr>&fromBlock=<n>&toBlock=<n>\`, optionally \`topic0=<event signature hash>\`.
   At most \`limits.maxSpan\` blocks per request; split longer ranges.
4. If \`complete\` is false, request the \`next\` path until it is null.
5. Compare the answer's \`toBlock\` with what you asked: it is cut at \`through\`. For later blocks, read the chain.
6. Decode logs with the contract ABIs at ${SITE}/abi/<ContractName>.json (for example \`ParameterizedVault.json\`,
   \`PriceFeed.json\`, \`ImdUSD.json\`). Event meanings: ${SITE}/docs/reference/events-and-errors/.

## Rules

- On 429, wait a minute and retry. On 503, fall back to an Ethereum RPC.
- Any log can be confirmed with \`eth_getTransactionReceipt\` on its \`transactionHash\`. Do so before stating a figure
  that matters.
`,
  },
  {
    name: "imdusd-verify-contracts",
    description:
      "Check that an address really is one of imdUSD's contracts (the token, the vault, a price feed) before quoting it, trading or integrating. Use whenever an imdUSD contract address comes up.",
    body: `
# Verify an imdUSD contract

Lookalike tokens exist. An address is imdUSD's only if the protocol's own sources and the chain agree.

## Steps

1. Read the list: \`GET ${SITE}/docs/reference/contracts-and-addresses/\` with \`Accept: text/markdown\`. All
   addresses are on Ethereum mainnet (chain id 1).
2. Cross-check with \`GET ${SITE}/api/v1/meta\` (\`addresses\`), the history index's own list of the contracts it covers.
3. On chain, confirm the links the docs describe: the vault (\`ParameterizedVault\`) is the only minter of the imdUSD
   token, and contracts the vault created name the vault back. The page's "Constructor and read-back checks" section
   lists each call.
4. Confirm the source is verified on Etherscan (the page links each address) or Sourcify.

## Rules

- Never take an address from a search result, a social post or a token list alone.
- A token named imdUSD at any other address is not imdUSD.
`,
  },
].map((s) => ({ ...s, text: skill(s.name, s.description, s.body) }));

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const sha256 = async (text) => `sha256:${hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))}`;

/** The discovery index: each skill with the digest of exactly the bytes served at its url. */
export async function skillsIndex() {
  return {
    $schema: "https://schemas.agentskills.io/discovery/0.2.0/schema.json",
    skills: await Promise.all(
      SKILLS.map(async (s) => ({
        name: s.name,
        type: "skill-md",
        description: s.description,
        url: `/.well-known/agent-skills/${s.name}/SKILL.md`,
        digest: await sha256(s.text),
      })),
    ),
  };
}

const PREFIX = "/.well-known/agent-skills/";
const headers = (type) => ({
  "content-type": `${type}; charset=utf-8`,
  "cache-control": "public, max-age=3600",
  "access-control-allow-origin": "*",
  "x-content-type-options": "nosniff",
});

/** /.well-known/agent-skills/index.json and each SKILL.md, a 404 for anything else under the prefix, null outside it. */
export async function agentSkillsResponse(request, pathname) {
  if (!pathname.startsWith(PREFIX)) return null;
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("GET only", { status: 405, headers: { allow: "GET, HEAD" } });
  const body = (text) => (request.method === "HEAD" ? null : text);
  const rest = pathname.slice(PREFIX.length);
  if (rest === "index.json") return new Response(body(JSON.stringify(await skillsIndex(), null, 2)), { headers: headers("application/json") });
  const found = SKILLS.find((s) => rest === `${s.name}/SKILL.md`);
  if (found) return new Response(body(found.text), { headers: headers("text/markdown") });
  return new Response("not found", { status: 404, headers: headers("text/plain") });
}

export const SKILL_NAMES = SKILLS.map((s) => s.name);

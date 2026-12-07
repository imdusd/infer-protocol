// Machine-readable discovery for imdusd.com: the homepage's Link header (RFC 8288), the API catalog at
// /.well-known/api-catalog (RFC 9727, a linkset) and an OpenAPI description of the public history API
// (worker/history-api.js). Only resources that exist are linked; nothing here is a promise of a new service.
import { MAX_SPAN, MAX_ROWS } from "./history-api.js";

const SITE = "https://imdusd.com";

/** The homepage's Link header: where an agent finds the API catalog, the API description, the docs and llms.txt. */
export const HOME_LINKS = [
  `</.well-known/api-catalog>; rel="api-catalog"; type="application/linkset+json"`,
  `</api/openapi.json>; rel="service-desc"; type="application/vnd.oai.openapi+json"`,
  `</docs/>; rel="service-doc"; type="text/html"`,
  `</llms.txt>; rel="describedby"; type="text/markdown"`,
].join(", ");

/** RFC 9727 API catalog: the one public API, with its OpenAPI description, its docs and its status document (/meta). */
export const API_CATALOG = {
  linkset: [
    {
      anchor: `${SITE}/api/v1/`,
      "service-desc": [{ href: `${SITE}/api/openapi.json`, type: "application/vnd.oai.openapi+json" }],
      "service-doc": [{ href: `${SITE}/docs/reference/history-api/`, type: "text/html" }],
      status: [{ href: `${SITE}/api/v1/meta`, type: "application/json" }],
    },
  ],
};

const hex = (pattern, description) => ({ type: "string", pattern, description });
const LOG = {
  type: "object",
  description: "One log, shaped like an eth_getLogs result so it can be checked against the chain by its transaction hash.",
  properties: {
    address: hex("^0x[0-9a-f]{40}$", "The contract that emitted the log."),
    blockNumber: hex("^0x[0-9a-f]+$", "Block number, hex."),
    blockHash: { type: "string" },
    blockTimestamp: { type: ["string", "null"], description: "Block time in seconds, hex, when recorded." },
    transactionHash: { type: "string" },
    transactionIndex: { type: ["string", "null"] },
    logIndex: hex("^0x[0-9a-f]+$", "Log index in the block, hex."),
    topics: { type: "array", items: { type: "string" } },
    data: { type: "string" },
    removed: { type: "boolean", const: false },
  },
};
const BASE = {
  chainId: { type: "integer", description: "1, Ethereum mainnet." },
  launchId: { type: "string" },
  through: { type: ["integer", "null"], description: "The last block indexed." },
  unverified: {
    type: "boolean",
    description: "True while a reconciliation has found a mismatch that is not yet cleared: do not trust the index while it is set.",
  },
};
const ERROR = { type: "object", properties: { error: { type: "string" } } };

/** OpenAPI 3.1 description of /api/v1, matching worker/history-api.js. */
export const OPENAPI = {
  openapi: "3.1.0",
  info: {
    title: "imdUSD public history index",
    version: "1",
    description:
      "Read-only raw on-chain logs of imdUSD's public contracts on Ethereum mainnet, indexed from launch. " +
      "Responses carry `through` (the last block indexed) and `unverified`. CORS is open; requests that miss " +
      "Cloudflare's cache are rate limited per visitor.",
  },
  externalDocs: { url: `${SITE}/docs/reference/history-api/` },
  servers: [{ url: `${SITE}/api/v1` }],
  paths: {
    "/meta": {
      get: {
        operationId: "getMeta",
        summary: "The index's state, the contract addresses it covers and its limits.",
        responses: {
          200: {
            description: "Index metadata.",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    ...BASE,
                    unverifiedWindows: { type: "array", items: {} },
                    floor: { type: "integer", description: "The first block the index holds." },
                    finality: { type: "integer", description: "Blocks are written this many below the chain head." },
                    updatedAt: { type: ["string", "null"], format: "date-time" },
                    verifiedAt: { type: ["string", "null"], format: "date-time" },
                    addresses: { type: "object", additionalProperties: { type: "string" }, description: "Indexed contracts by name." },
                    pegPool: { type: "object", description: "The imdUSD/USDC peg pool: pool id, first block and event topics." },
                    limits: {
                      type: "object",
                      properties: { maxSpan: { type: "integer" }, maxRows: { type: "integer" }, maxAddresses: { type: "integer" } },
                    },
                  },
                },
              },
            },
          },
          503: { description: "The index could not be read.", content: { "application/json": { schema: ERROR } } },
        },
      },
    },
    "/logs": {
      get: {
        operationId: "getLogs",
        summary: `Logs from indexed contracts in a block range of at most ${MAX_SPAN} blocks, ${MAX_ROWS} logs per response.`,
        parameters: [
          { name: "address", in: "query", required: true, description: "1 to 10 indexed contract addresses, comma separated (see /meta).", schema: { type: "string" } },
          { name: "fromBlock", in: "query", required: true, description: "First block, decimal or 0x hex.", schema: { type: "string" } },
          { name: "toBlock", in: "query", required: true, description: `Last block, decimal or 0x hex; at most ${MAX_SPAN - 1} after fromBlock.`, schema: { type: "string" } },
          { name: "topic0", in: "query", required: false, description: "1 to 4 event signatures (32-byte hex), comma separated.", schema: { type: "string" } },
          { name: "topic1", in: "query", required: false, description: "1 to 4 first indexed arguments (32-byte hex), comma separated.", schema: { type: "string" } },
          { name: "after", in: "query", required: false, description: "Continue after <block>:<logIndex>; the `next` link carries it.", schema: { type: "string", pattern: "^[0-9]+:[0-9]+$" } },
        ],
        responses: {
          200: {
            description: "Logs in block and log order.",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    ...BASE,
                    fromBlock: { type: "integer" },
                    toBlock: { type: "integer", description: "The range answered, capped at `through`." },
                    complete: { type: "boolean", description: `False when more than ${MAX_ROWS} logs matched: follow \`next\`.` },
                    next: { type: ["string", "null"], description: "Path of the next page, or null." },
                    logs: { type: "array", items: LOG },
                  },
                },
              },
            },
          },
          400: { description: "A malformed or out-of-range query.", content: { "application/json": { schema: ERROR } } },
          429: { description: "Rate limited: retry in a minute.", content: { "application/json": { schema: ERROR } } },
          503: { description: "The index could not be read.", content: { "application/json": { schema: ERROR } } },
        },
      },
    },
  },
};

const jsonResponse = (body, type, request) =>
  new Response(request.method === "HEAD" ? null : JSON.stringify(body, null, 2), {
    headers: {
      "content-type": `${type}; charset=utf-8`,
      "cache-control": "public, max-age=3600",
      "access-control-allow-origin": "*",
      "x-content-type-options": "nosniff",
      // Machine-readable descriptions: agents fetch them; search engines need not list them.
      "x-robots-tag": "noindex",
    },
  });

/** /.well-known/api-catalog and /api/openapi.json, or null for any other path. */
export function discoveryResponse(request, pathname) {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  if (pathname === "/.well-known/api-catalog") {
    const res = jsonResponse(API_CATALOG, "application/linkset+json", request);
    // RFC 9727 section 2: the catalog names itself.
    res.headers.set("link", `</.well-known/api-catalog>; rel="api-catalog"`);
    return res;
  }
  if (pathname === "/api/openapi.json") return jsonResponse(OPENAPI, "application/vnd.oai.openapi+json", request);
  return null;
}

/** The homepage response with its Link header added (HTML and Markdown alike). */
export function withHomeLinks(response) {
  const headers = new Headers(response.headers);
  headers.append("link", HOME_LINKS);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

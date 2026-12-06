// X player cards: X shows the card's page itself inside a post, in a frame. _headers forbids every frame
// (`frame-ancestors 'none'`, `X-Frame-Options: DENY`) on both sites, and each Worker answers its card routes alone
// with X's origins as their frame ancestors instead (worker/infer.js: /buy/ and /97/; worker/index.js: /deposits).
// A card's scripts and styles are ordinary assets and keep the site's headers; only the document itself may be
// framed, and only by X.
export const FRAME_ANCESTORS =
  "frame-ancestors https://x.com https://*.x.com https://twitter.com https://*.twitter.com";

/** The response with X's origins as its only frame ancestors and no X-Frame-Options. */
export function frameable(response) {
  const headers = new Headers(response.headers);
  const csp = headers.get("Content-Security-Policy");
  if (csp)
    headers.set(
      "Content-Security-Policy",
      csp.replace(/frame-ancestors [^;]*/, FRAME_ANCESTORS),
    );
  headers.delete("X-Frame-Options");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/** imdusd.com's card: /deposits (vite.config.ts DEPOSITS_PLAYER). wrangler.jsonc runs the Worker first for exactly
 * these paths, so every other page keeps _headers' DENY untouched. (Here, not in worker/index.js: a Worker entry
 * module may export only handlers.) */
export const IMDUSD_FRAMEABLE = new Set(["/deposits", "/deposits.html"]);

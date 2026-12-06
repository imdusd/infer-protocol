// imdusd.com/deposits: the sIMD locked in the imdUSD v1 vault over time, for an X player card
// (Deposits.tsx). Light by design, since it runs inside a post:
//
//   history  the vault's Lock, Free, Bite and Cash logs from the public history index (imdusd.com/api/v1, the same
//            index the stats page reads), one small request per aligned 50,000-block chunk (closed chunks are
//            cached by Cloudflare for a day and kept here for the page's life). Each log carries its block's time.
//   state    two eth_calls: sIMD.balanceOf(vault) at the index's `through` block (the anchor), and at the head one
//            Multicall3 read of the balance, sIMD.convertToAssets and the head's number and time.
//
// The series is rebuilt BACKWARDS from the anchor, so every point is an exact on-chain balance as long as every
// movement of sIMD in or out of the vault emits one of the four events. Checked against balanceOf at ten blocks
// and against every sIMD transfer to and from the vault (2026-12-06, block 26,573,574): Lock adds `amount`, Free
// removes `amount`, Bite removes `collateralSeized` (liquidator and fees together), and Cash removes
// `gemOut - reserveOut` (the part of a redemption paid from the Treasury's reserve never touched the vault). The one
// difference left is ~0.00002 sIMD of rounding on one redemption. sIMD sent to the vault outside these calls would
// shift history before it by that amount; none has been.
import { createReadClient } from "./read-client";
import { fallback, http, parseAbi, type Address, type Transport } from "viem";
import { CHUNK, LAUNCH_BLOCK, moveOf, rebuild, SIMD, SIMD_DECIMALS, TOPICS, VAULT, type Move, type Point } from "./deposits-series";
export { shares, windowOf, type Point } from "./deposits-series";
import deployment from "../deployment-source.json";
import archiveRpcs from "./archive-rpc.json";

const MULTICALL3: Address = "0xcA11bde05977b3631167028862bE2a173976CA11";
const TIMEOUT_MS = 8000;

/* ---------- reads ---------- */

/** Where /api/v1 lives: this origin on imdusd.com, the live site from anywhere else (local preview). */
export function indexBase(): string {
  return typeof location !== "undefined" && location.hostname === "imdusd.com" ? location.origin : "https://imdusd.com";
}

async function getJson(url: string, fresh: boolean): Promise<any> {
  const r = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: fresh ? "no-store" : "default" });
  if (!r.ok) throw Error(`history index answered ${r.status}`);
  return r.json();
}

const closed = new Map<number, Promise<Move[]>>();
async function chunk(base: string, from: number, to: number, fresh: boolean): Promise<Move[]> {
  const topics = Object.values(TOPICS).slice().sort().join(",");
  let path: string | null = `/api/v1/logs?address=${VAULT.toLowerCase()}&fromBlock=${from}&toBlock=${to}&topic0=${topics}`;
  const out: Move[] = [];
  for (let page = 0; path; page++) {
    if (page > 50) throw Error("history index pagination did not end");
    const body: any = await getJson(new URL(path, base).href, fresh);
    if (body?.chainId !== 1 || body.unverified !== false || !Array.isArray(body.logs) || typeof body.through !== "number")
      throw Error("history index answer unusable");
    if (body.through < to) throw Error("history index is behind the range asked for");
    for (const l of body.logs) {
      const m = moveOf(l);
      if (m.block < from || m.block > to) throw Error("history index log outside the range asked for");
      out.push(m);
    }
    if (body.next !== null && (typeof body.next !== "string" || !body.next.startsWith("/api/v1/logs?"))) throw Error("malformed next");
    path = body.next;
  }
  return out;
}

/** Every sIMD movement from launch to the index's `through`, and `through`. Throws when the index cannot be used. */
export async function readMoves(base = indexBase()): Promise<{ through: number; moves: Move[] }> {
  const meta = await getJson(new URL("/api/v1/meta", base).href, true);
  if (meta?.chainId !== 1 || meta.unverified !== false || !Number.isSafeInteger(meta.through) || meta.through < LAUNCH_BLOCK)
    throw Error("history index unavailable");
  const through: number = meta.through;
  const parts: Promise<Move[]>[] = [];
  for (let a = Math.floor(LAUNCH_BLOCK / CHUNK) * CHUNK; a <= through; a += CHUNK) {
    const end = a + CHUNK - 1;
    if (end < through) {
      let p = closed.get(a);
      if (!p) {
        p = chunk(base, a, end, false);
        closed.set(a, p);
        const mine = p;
        p.catch(() => closed.get(a) === mine && closed.delete(a));
      }
      parts.push(p);
    } else parts.push(chunk(base, a, through, true));
  }
  return { through, moves: (await Promise.all(parts)).flat() };
}

/** A sandboxed frame (X shows player cards in one) has the origin "null": /rpc answers no CORS, so it is skipped. */
const sandboxed = () => typeof window !== "undefined" && window.origin === "null";
function transport(urls: string[]): Transport {
  const own = !sandboxed() && typeof location !== "undefined" && location.hostname === "imdusd.com"
    ? [http(new URL("/rpc", location.origin).href, { timeout: TIMEOUT_MS, retryCount: 0, batch: { batchSize: 20, wait: 16 } })]
    : [];
  return fallback([...own, ...[...new Set(urls)].map((u) => http(u, { timeout: TIMEOUT_MS, retryCount: 0 }))]);
}
const gateways: string[] = (archiveRpcs as Record<string, string[]>)["1"] ?? [];
let clients: { head: ReturnType<typeof createReadClient>; past: ReturnType<typeof createReadClient> } | undefined;
function readClients() {
  if (!clients) {
    const rpcs = deployment.network.rpcUrls as string[];
    clients = {
      head: createReadClient({ transport: transport(rpcs) }),
      // State a few dozen blocks back: the keyless archive gateways first, then the public RPCs (most keep 128 blocks).
      past: createReadClient({ transport: transport([...gateways, ...rpcs]) }),
    };
  }
  return clients;
}

const ABI = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function convertToAssets(uint256) view returns (uint256)",
  "function getBlockNumber() view returns (uint256)",
  "function getCurrentBlockTimestamp() view returns (uint256)",
]);
export type Head = { block: number; t: number; shares: bigint; imdPerShare: number };
/** The balance now, IMD per sIMD, and the head's number and time, in one Multicall3 call. */
export async function readHead(): Promise<Head> {
  const [bal, assets, block, t] = (await readClients().head.multicall({
    multicallAddress: MULTICALL3,
    allowFailure: false,
    contracts: [
      { address: SIMD, abi: ABI, functionName: "balanceOf", args: [VAULT] },
      { address: SIMD, abi: ABI, functionName: "convertToAssets", args: [10n ** BigInt(SIMD_DECIMALS)] },
      { address: MULTICALL3, abi: ABI, functionName: "getBlockNumber" },
      { address: MULTICALL3, abi: ABI, functionName: "getCurrentBlockTimestamp" },
    ],
  } as never)) as unknown as [bigint, bigint, bigint, bigint];
  return { block: Number(block), t: Number(t), shares: bal, imdPerShare: Number(assets) / 1e18 };
}
/** sIMD.balanceOf(vault) at a past block. */
export async function balanceAt(block: number): Promise<bigint> {
  return (await readClients().past.readContract({
    address: SIMD,
    abi: ABI,
    functionName: "balanceOf",
    args: [VAULT],
    blockNumber: BigInt(block),
  } as never)) as bigint;
}

export type Collateral = {
  head: Head;
  /** Undefined when the history could not be read: the card then shows the balance now and says so. */
  points?: Point[];
  historyError?: string;
};
/** Everything the card draws. Throws only when the head cannot be read at all. */
export async function readCollateral(): Promise<Collateral> {
  const history = readMoves().then(async ({ through, moves }) => rebuild(moves, await balanceAt(through), through));
  history.catch(() => undefined); // read below, unless the head fails first
  const head = await readHead();
  try {
    const points = await history;
    if (!points.length) throw Error("no history");
    const last = points[points.length - 1];
    // The head, unless the index is somehow ahead of it.
    if (head.block > last.block) points.push({ t: head.t, block: head.block, shares: head.shares });
    return { head, points };
  } catch (e) {
    return { head, historyError: e instanceof Error ? e.message : String(e) };
  }
}

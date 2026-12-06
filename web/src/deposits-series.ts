// /deposits' pure part (deposits-data.ts reads, this builds): the vault's sIMD movements decoded from its logs, and
// the balance series rebuilt from them. No imports beyond viem, so node:test runs it as is (tests/deposits.test.mjs).
import { formatUnits, toEventSelector, type Address } from "viem";

export const VAULT: Address = "0x0b69F8DA8D8cE521d74Ea69a7A3475B77302EF82";
/** sIMD (IdentityMD's staked IMD, the vault's gem): 24 decimals; its assets (IMD) have 18. */
export const SIMD: Address = "0x9Efa934D9fAd4AE28c998a40195646b965a97247";
export const SIMD_DECIMALS = 24;
export const LAUNCH_BLOCK = 26166417;
/** The index's span cap; requests are aligned to it so a closed chunk is the same URL for every visitor. */
export const CHUNK = 50_000;

export const TOPICS = {
  lock: toEventSelector("Lock(address,uint256)"),
  free: toEventSelector("Free(address,uint256)"),
  bite: toEventSelector("Bite(address,address,uint256,uint256)"),
  cash: toEventSelector("Cash(address,address,uint256,uint256,uint256,uint256,uint256)"),
} as const;

export type IndexLog = {
  address: string;
  blockNumber: string;
  blockTimestamp?: string | null;
  transactionHash: string;
  logIndex: string;
  topics: string[];
  data: string;
  removed?: boolean;
};
/** One movement of sIMD in or out of the vault (shares, 24 decimals), at its block's time. */
export type Move = { block: number; logIndex: number; t: number; delta: bigint };
/** The vault's sIMD balance after `block`. */
export type Point = { t: number; block: number; shares: bigint };

const word = (data: string, i: number) => BigInt("0x" + data.slice(2 + i * 64, 2 + (i + 1) * 64));
const HEX32 = /^0x[0-9a-f]{64}$/i;

/** A vault log as a movement of sIMD, or an error for anything that is not one of the four events, well formed. */
export function moveOf(l: IndexLog): Move {
  const ok =
    l &&
    typeof l.address === "string" &&
    l.address.toLowerCase() === VAULT.toLowerCase() &&
    /^0x[0-9a-f]+$/i.test(l.blockNumber) &&
    /^0x[0-9a-f]+$/i.test(l.logIndex) &&
    typeof l.blockTimestamp === "string" &&
    /^0x[0-9a-f]+$/i.test(l.blockTimestamp) &&
    HEX32.test(l.transactionHash) &&
    Array.isArray(l.topics) &&
    l.topics.length >= 1 &&
    l.topics.every((t) => typeof t === "string" && HEX32.test(t)) &&
    typeof l.data === "string" &&
    /^0x([0-9a-f]{64})*$/i.test(l.data) &&
    l.removed !== true;
  if (!ok) throw Error("malformed vault log");
  const words = (l.data.length - 2) / 64;
  const topic = l.topics[0].toLowerCase();
  let delta: bigint;
  if (topic === TOPICS.lock && words >= 1) delta = word(l.data, 0);
  else if (topic === TOPICS.free && words >= 1) delta = -word(l.data, 0);
  else if (topic === TOPICS.bite && words >= 2) delta = -word(l.data, 1);
  else if (topic === TOPICS.cash && words >= 3) delta = word(l.data, 2) - word(l.data, 1);
  else throw Error("unexpected vault log");
  return { block: Number(BigInt(l.blockNumber)), logIndex: Number(BigInt(l.logIndex)), t: Number(BigInt(l.blockTimestamp!)), delta };
}

/**
 * The balance after every block with a movement, rebuilt backwards from `anchor` (balanceOf at `anchorBlock`).
 * Movements after the anchor are ignored (the head point covers them). The first point is the balance before the
 * first movement, at that movement's time.
 */
export function rebuild(moves: Move[], anchor: bigint, anchorBlock: number): Point[] {
  const sorted = moves.filter((m) => m.block <= anchorBlock).sort((a, b) => a.block - b.block || a.logIndex - b.logIndex);
  const out: Point[] = [];
  let v = anchor;
  for (let i = sorted.length - 1; i >= 0; i--) {
    const m = sorted[i];
    // Several movements in one block are one point: the balance after the last of them.
    if (!out.length || out[out.length - 1].block !== m.block) out.push({ t: m.t, block: m.block, shares: v });
    v -= m.delta;
  }
  // Before the first movement: ~0 (a redemption's rounding can leave a few wei of drift, never shown below zero).
  if (sorted.length) out.push({ t: sorted[0].t, block: sorted[0].block - 1, shares: v < 0n ? 0n : v });
  return out.reverse();
}

/** The last point at or before `t` (the first point when `t` is earlier than all of them). */
export function at(points: Point[], t: number): Point {
  let p = points[0];
  for (const q of points) {
    if (q.t <= t) p = q;
    else break;
  }
  return p;
}

/** The points a range draws: the value at its start (moved to the start), then every point inside it. */
export function windowOf(points: Point[], days: number): { t0: number; t1: number; points: Point[]; base: Point } {
  const t1 = points[points.length - 1].t;
  const t0 = days ? t1 - days * 86_400 : points[0].t;
  // Since launch: every point, starting from the empty vault before the first deposit.
  if (!days) return { t0, t1, base: points[0], points };
  const base = at(points, t0);
  const inside = points.filter((p) => p.t > t0);
  return { t0, t1, base, points: [{ ...base, t: Math.max(base.t, t0) }, ...inside] };
}

/** Shares as a number of sIMD (exact decimal conversion, then one rounding). */
export const shares = (v: bigint) => Number(formatUnits(v, SIMD_DECIMALS));

// "Borrow when the price lands": a borrow the viewer asked for while price actions were paused, kept in this tab
// until the feeds are fresh again, when its review is opened for them to sign. Pure, so it is unit-tested apart
// from the page.
//
// Nothing here is on chain and nobody else can act on it: v1's vault lets only the borrower's own wallet draw, so
// the page can prepare the borrow but the viewer signs it. The intent lives in sessionStorage: it survives a
// reload of this tab and is gone when the tab closes, which is what "keep this tab open" promises.

export type Who = { account: string; chainId: number; vault: string };
export type BorrowIntent = Who & {
  /** Debt to add, in wei, as a decimal string (bigints do not survive JSON). */
  amount: string;
  /** When it was asked for, unix seconds (chain time). */
  at: number;
};

/** An intent older than this is dropped, not offered: the asker gives up on an order after the same two hours,
 * and a borrow sized hours ago should be looked at again. */
export const INTENT_LIFETIME = 2 * 3600;
const KEY = "imdusd.borrow-when-fresh";
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The stored intent, only if it is well formed and belongs to this wallet, chain and vault. */
export function parseIntent(text: string | null | undefined, who: Who): BorrowIntent | undefined {
  if (!text) return undefined;
  try {
    const i = JSON.parse(text);
    if (
      !i ||
      typeof i.account !== "string" ||
      typeof i.vault !== "string" ||
      typeof i.amount !== "string" ||
      !/^[1-9][0-9]{0,77}$/.test(i.amount) ||
      !Number.isSafeInteger(i.at) ||
      i.at <= 0 ||
      i.chainId !== who.chainId ||
      !same(i.account, who.account) ||
      !same(i.vault, who.vault)
    )
      return undefined;
    return { account: i.account, chainId: i.chainId, vault: i.vault, amount: i.amount, at: i.at };
  } catch {
    return undefined;
  }
}
export function loadIntent(who: Who): BorrowIntent | undefined {
  try {
    return parseIntent(sessionStorage.getItem(KEY), who);
  } catch {
    return undefined;
  }
}
export function storeIntent(i: BorrowIntent | undefined) {
  try {
    if (i) sessionStorage.setItem(KEY, JSON.stringify(i));
    else sessionStorage.removeItem(KEY);
  } catch {
    /* No storage: the intent lasts until this page is reloaded. */
  }
}

export type Stage = "waiting" | "ready" | "expired" | "capped";
export function intentStage(i: BorrowIntent, x: { fresh: boolean; capReached: boolean; now: bigint }): Stage {
  // Chain time that reads before the intent (a re-read of an older block) is not age.
  if (x.now > BigInt(i.at) + BigInt(INTENT_LIFETIME)) return "expired";
  if (x.capReached) return "capped";
  return x.fresh ? "ready" : "waiting";
}

type Feed = { value: bigint; updated: bigint; stale: boolean; maxAge: bigint };
const span = (s: bigint) => (s < 3600n ? `${s / 60n}m` : s % 3600n < 60n ? `${s / 3600n}h` : `${s / 3600n}h ${(s % 3600n) / 60n}m`);
const pctOf = (bps: bigint) => `${bps / 100n}${bps % 100n ? `.${String(bps % 100n).padStart(2, "0").replace(/0$/, "")}` : ""}%`;
const NAMES: [string, string][] = [
  ["PriceFeed", "IMD price"],
  ["SpotFeed", "spot check"],
  ["NhiFeed", "network health reading"],
];

/** Why borrowing is paused, in one sentence a borrower can act on. Empty when the feeds give no reason. */
export function pausedWhy(feeds: Record<string, Feed | undefined>, skewBps: bigint | undefined, now: bigint): string {
  const old: string[] = [];
  for (const [key, name] of NAMES) {
    const f = feeds[key];
    if (!f || !f.updated || f.value <= 0n) old.push(`the ${name} has never been published`);
    else if (f.stale)
      old.push(`the ${name} is ${span(now > f.updated ? now - f.updated : 0n)} old (the vault accepts one for ${span(f.maxAge)})`);
  }
  if (old.length) return `Borrowing is paused: ${old.join(", and ")}. A fresh update reopens it.`;
  const a = feeds.PriceFeed!.value;
  const b = feeds.SpotFeed!.value;
  const apart = ((a > b ? a - b : b - a) * 10000n) / a;
  if (skewBps !== undefined && apart > skewBps)
    return `Borrowing is paused: the IMD price and its spot check are ${pctOf(apart)} apart, and the vault allows ${pctOf(skewBps)}. An update that brings them together reopens it.`;
  for (const [key, name] of [["USD", "dollar price"], ["Collateral", "collateral price"]]) {
    const f = feeds[key];
    if (!f || f.stale || !f.updated || f.value <= 0n) return `Borrowing is paused: the ${name} is out of date.`;
  }
  return "";
}

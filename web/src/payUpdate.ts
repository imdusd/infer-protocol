// How a wallet pays for a price update, in IMD it holds or IMD it has staked as sIMD. Pure, so it is unit-tested
// apart from the page.
//
// The asker pulls plain IMD. A borrower often holds none: theirs is staked. So when the wallet's IMD falls short,
// exactly the shortfall is unstaked from the wallet's own sIMD first, in the same batch as the approval and the
// purchase. Only sIMD in the wallet counts: collateral locked in the vault cannot be freed while the feeds are
// stale, which is when an update is bought.

export type PayInput = {
  /** What the purchase costs, in IMD wei. */
  total: bigint;
  /** IMD in the wallet; absent when no wallet is connected or it could not be read. */
  balance?: bigint;
  /** IMD the asker may already pull from the wallet. */
  allowance?: bigint;
  /** IMD the wallet can unstake from its own sIMD right now (the staking vault's maxWithdraw); absent when the
   * collateral is not a share of the pay token, or the read failed. */
  unstakable?: bigint;
};

export type PayPlan = {
  /** IMD to unstake first: exactly the shortfall, never more. Zero when the wallet's IMD covers the cost. */
  unstake: bigint;
  /** The asker's allowance is below the cost, so an exact approval goes in front of the purchase. */
  approve: boolean;
  /** IMD still missing after counting what can be unstaked. Zero when the purchase can be paid. */
  missing: bigint;
};

export function planPayment({ total, balance, allowance, unstakable }: PayInput): PayPlan {
  const approve = allowance === undefined || allowance < total;
  // An unread balance is not a zero balance: nothing is unstaked on a guess, and the chain decides.
  if (balance === undefined || balance >= total) return { unstake: 0n, approve, missing: 0n };
  const need = total - balance;
  if (unstakable !== undefined && unstakable >= need) return { unstake: need, approve, missing: 0n };
  return { unstake: 0n, approve, missing: need - (unstakable ?? 0n) };
}

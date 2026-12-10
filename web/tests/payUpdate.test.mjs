import { test } from "node:test";
import assert from "node:assert/strict";
import { planPayment } from "../src/payUpdate.ts";
const IMD = 10n ** 18n;

test("wallet IMD covers the cost: nothing is unstaked", () => {
  assert.deepEqual(planPayment({ total: IMD, balance: 2n * IMD, allowance: 0n, unstakable: 50n * IMD }), {
    unstake: 0n, approve: true, missing: 0n,
  });
});

test("exactly enough IMD and allowance: a bare purchase", () => {
  assert.deepEqual(planPayment({ total: IMD, balance: IMD, allowance: IMD, unstakable: 0n }), {
    unstake: 0n, approve: false, missing: 0n,
  });
});

test("no IMD, enough sIMD: unstakes exactly the cost", () => {
  assert.deepEqual(planPayment({ total: IMD, balance: 0n, allowance: 0n, unstakable: 3n * IMD }), {
    unstake: IMD, approve: true, missing: 0n,
  });
});

test("some IMD: unstakes only the shortfall", () => {
  const p = planPayment({ total: IMD, balance: IMD / 4n, allowance: 0n, unstakable: IMD });
  assert.equal(p.unstake, (3n * IMD) / 4n);
  assert.equal(p.missing, 0n);
});

test("sIMD exactly equal to the shortfall is enough", () => {
  assert.equal(planPayment({ total: IMD, balance: 0n, unstakable: IMD }).unstake, IMD);
});

test("IMD plus sIMD still short: nothing is unstaked and the gap is reported", () => {
  assert.deepEqual(planPayment({ total: IMD, balance: IMD / 4n, allowance: 0n, unstakable: IMD / 4n }), {
    unstake: 0n, approve: true, missing: IMD / 2n,
  });
});

test("no sIMD reading: short by the whole shortfall, nothing unstaked", () => {
  assert.deepEqual(planPayment({ total: IMD, balance: 0n, allowance: IMD }), { unstake: 0n, approve: false, missing: IMD });
});

test("an unread balance is not treated as zero", () => {
  assert.deepEqual(planPayment({ total: IMD, unstakable: 9n * IMD }), { unstake: 0n, approve: true, missing: 0n });
});

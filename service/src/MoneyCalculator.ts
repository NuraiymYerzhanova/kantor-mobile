/** Exact decimal arithmetic with whole numbers. Floating-point numbers are never used for money. */
function units(value: string, decimals: number): bigint {
  const [whole = '0', part = ''] = value.split('.');
  return BigInt(whole + part.padEnd(decimals, '0').slice(0, decimals));
}

/** amount × rate in PLN, rounded half up to 2 decimals. Example: 100.00 × 4.3120 = 431.20 */
export function plnValue(amount: string, rate: string): string {
  const product = units(amount, 2) * units(rate, 6); // 8 decimals
  const cents = (product + 500_000n) / 1_000_000n;
  return `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
}

export const isZero = (value: string) => units(value, 2) === 0n;
export const isLess = (a: string, b: string) => units(a, 2) < units(b, 2);

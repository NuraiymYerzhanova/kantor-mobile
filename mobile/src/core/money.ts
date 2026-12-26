/** Exact decimal arithmetic for the preview. The service calculates the final value. */
function units(value: string, decimals: number): bigint {
  const [whole = '0', part = ''] = value.split('.');
  return BigInt(whole + part.padEnd(decimals, '0').slice(0, decimals));
}
export function plnValue(amount: string, rate: string): string {
  const cents = (units(amount, 2) * units(rate, 6) + BigInt(500_000)) / BigInt(1_000_000);
  return `${cents / BigInt(100)}.${String(cents % BigInt(100)).padStart(2, '0')}`;
}

/** Turns "100", "100,5" or "100.50" into "100.50". Returns null for anything else or for zero. */
export function readAmount(text: string): string | null {
  const match = /^(\d{1,9})(?:[.,](\d{1,2}))?$/.exec(text.trim());
  if (!match) return null;
  const amount = `${BigInt(match[1]!)}.${(match[2] ?? '').padEnd(2, '0')}`;
  return /[1-9]/.test(amount) ? amount : null;
}

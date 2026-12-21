/** Works on the text itself, so no amount passes through a floating-point number. */
export function money(value: string): string {
  const [whole = '0', cents = '00'] = value.split('.');
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}.${cents}`;
}
/** 4.312000 -> 4.3120, but 0.012315 stays 0.012315 */
export const rate = (value: string) => value.replace(/(\.\d{4}\d*?)0+$/, '$1');

const two = (n: number) => String(n).padStart(2, '0');
export function dateTime(iso: string): string {
  const d = new Date(iso);
  return `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}, ${two(d.getHours())}:${two(d.getMinutes())}`;
}
export const day = (date: string) => date.split('-').reverse().join('.');
/** The date `count` days before another date, both as YYYY-MM-DD. */
export const daysBefore = (date: string, count: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) - count * 86_400_000).toISOString().slice(0, 10);

/** Keep counts exact below 1,000, then advance by hundreds without rounding up. */
export function formatCompactCount(value: number): string {
  const count = Math.max(0, Math.floor(value));
  return count < 1000 ? String(count) : `${Math.floor(count / 100) / 10}k`;
}

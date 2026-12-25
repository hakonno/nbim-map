/** Countries with the most properties first, ties in the given order. */
export function rankCountries(
  names: string[],
  points: { country: string }[],
): { name: string; n: number }[] {
  const totals = new Map<string, number>();
  for (const { country } of points)
    totals.set(country, (totals.get(country) ?? 0) + 1);
  return names
    .map((name) => ({ name, n: totals.get(name) ?? 0 }))
    .sort((a, b) => b.n - a.n);
}

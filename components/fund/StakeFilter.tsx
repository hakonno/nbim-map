import { ChevronDown } from "lucide-react";
import { useMemo } from "react";
import { count } from "@/lib/atlas";
import type { Borrower, Company } from "@/lib/fund";
import { minima } from "@/lib/holdingOrder";

export function StakeFilter({
  rows,
  minimum,
  onChange,
}: {
  rows: (Company | Borrower)[];
  minimum: number;
  onChange: (value: number) => void;
}) {
  // Count before applying the minimum, so the other choices remain meaningful.
  const options = useMemo(
    () =>
      minima.map((value) => ({
        value,
        total: value
          ? rows.reduce((n, x) => n + Number("own" in x && x.own >= value), 0)
          : rows.length,
      })),
    [rows],
  );
  return (
    <label className="stake-filter" data-active={!!minimum || undefined}>
      {minimum ? `Stake ≥ ${minimum}%` : "All stakes"}
      <ChevronDown aria-hidden />
      <select
        aria-label="Minimum stake"
        value={minimum}
        onChange={(event) => onChange(Number(event.target.value))}
      >
        {options.map(({ value, total }) => (
          <option key={value} value={value}>
            {value ? `At least ${value}%` : "All stakes"} ({count(total)})
          </option>
        ))}
      </select>
    </label>
  );
}

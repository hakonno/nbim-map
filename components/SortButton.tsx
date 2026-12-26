import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { ascending, orders, type Column, type Order } from "@/lib/holdingOrder";

export function SortButton({
  column,
  order,
  onSort,
  children,
}: {
  column: Column;
  order: Order | "";
  onSort: (next: Order) => void;
  children: string;
}) {
  const [first, second] = orders[column];
  const active = order === first || order === second;
  const Icon = !active ? ArrowUpDown : ascending(order) ? ArrowUp : ArrowDown;
  const direction = ascending(order) ? "ascending" : "descending";
  return (
    <button
      className="sort-button"
      aria-label={`Sort by ${children}${active ? ", currently " + direction : ""}`}
      aria-pressed={active}
      onClick={() => onSort(order === first ? second : first)}
    >
      {children}
      <Icon aria-hidden />
    </button>
  );
}

import { Map, Building2, ChartNoAxesColumn } from "lucide-react";

const tabs = { Map, Properties: Building2, Changes: ChartNoAxesColumn };
export type MobileTab = keyof typeof tabs;

export function MobileNavigation({
  tab,
  navigate,
}: {
  tab: MobileTab;
  navigate: (next: MobileTab) => void;
}) {
  return (
    <div role="navigation" aria-label="Mobile" className="mobile-nav">
      {(Object.keys(tabs) as MobileTab[]).map((name) => {
        const Icon = tabs[name];
        return (
          <button
            key={name}
            aria-current={name === tab ? "page" : undefined}
            onClick={() => navigate(name)}
          >
            <Icon aria-hidden />
            {name}
          </button>
        );
      })}
    </div>
  );
}

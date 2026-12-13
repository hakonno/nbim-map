export type Observation = number | null;

// The archive is newest first. Compare adjacent reports only. A gap breaks
// continuity, so the next reported stake has no meaningful signed change.
export function ownershipEvents(values: Observation[]) {
  const first = values.findLastIndex((v) => v !== null);
  const events = [];
  for (let i = 0; i <= first; i++) {
    const value = values[i],
      prior = values[i + 1];
    if (i === first) events.push({ i, label: "First listed" });
    else if (value === prior) continue;
    else if (value === null) events.push({ i, label: "Not listed" });
    else if (prior === null) events.push({ i, label: "Listed again" });
    else {
      const change = Number((value - prior).toFixed(6));
      events.push({
        i,
        label: (change > 0 ? "+" : "−") + Math.abs(change) + " pp",
      });
    }
  }
  return events;
}

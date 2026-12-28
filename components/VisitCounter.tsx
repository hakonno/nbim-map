"use client";

import { useEffect } from "react";
import { countVisits } from "@/lib/visits";

export function VisitCounter({ endpoint }: { endpoint: string }) {
  useEffect(() => countVisits(endpoint), [endpoint]);
  return null;
}

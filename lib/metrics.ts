// Dashboard numbers. Every number is computed from runs that actually happened. Nothing is seeded.

import type { Run } from "./store";
import { finalStatus } from "./store-shared";
import type { Status } from "./types";

export interface Metrics {
  total: number;
  byStatus: Record<Status, number>;
  straightThroughRate: number; // approved by the system with no human change, as a share of decided runs
  avgDecisionSeconds: number;
  overrides: number;
  topReasons: { label: string; count: number }[];
  resolvedLoops: number; // vendors who went pending_vendor -> approved on a resubmission
}

export function computeMetrics(runs: Run[]): Metrics {
  const decided = runs.filter((r) => r.decision);
  const byStatus: Record<Status, number> = { approved: 0, pending_vendor: 0, pending_review: 0, rejected: 0 };
  for (const r of decided) byStatus[finalStatus(r)!]++;

  const straight = decided.filter((r) => r.decision!.status === "approved" && !r.override).length;
  const durations = decided.filter((r) => r.completedAt).map((r) => (Date.parse(r.completedAt!) - Date.parse(r.createdAt)) / 1000);

  const reasons = new Map<string, number>();
  for (const r of decided)
    for (const c of r.decision!.checks)
      if (c.outcome !== "pass" && c.outcome !== "skipped") reasons.set(`${c.id} ${c.label}`, (reasons.get(`${c.id} ${c.label}`) ?? 0) + 1);

  const resolvedLoops = decided.filter((r) => r.resubmissionOf && finalStatus(r) === "approved").length;

  return {
    total: decided.length,
    byStatus,
    straightThroughRate: decided.length ? straight / decided.length : 0,
    avgDecisionSeconds: durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : 0,
    overrides: decided.filter((r) => r.override).length,
    topReasons: [...reasons.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count).slice(0, 6),
    resolvedLoops,
  };
}

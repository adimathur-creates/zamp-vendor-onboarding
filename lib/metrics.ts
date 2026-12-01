// Dashboard numbers. Every number is computed from runs that actually happened. Nothing is seeded.

import type { Run } from "./store";
import { finalStatus } from "./store-shared";
import type { Outcome, Status } from "./types";

export interface Metrics {
  total: number;
  byStatus: Record<Status, number>;
  straightThroughRate: number; // approved by the system with no human change, as a share of decided runs
  avgDecisionSeconds: number;
  overrides: number;
  topReasons: { label: string; count: number; outcome: Outcome }[]; // outcome: the most severe result that check gave
  resolvedLoops: number; // vendors who went pending_vendor -> approved on a resubmission
}

export function computeMetrics(runs: Run[]): Metrics {
  const decided = runs.filter((r) => r.decision);
  const byStatus: Record<Status, number> = { approved: 0, pending_vendor: 0, pending_review: 0, rejected: 0 };
  for (const r of decided) byStatus[finalStatus(r)!]++;

  const straight = decided.filter((r) => r.decision!.status === "approved" && !r.override).length;
  const durations = decided.filter((r) => r.completedAt).map((r) => (Date.parse(r.completedAt!) - Date.parse(r.createdAt)) / 1000);

  const SEVERITY: Outcome[] = ["vendor", "review", "reject"];
  const reasons = new Map<string, { count: number; outcome: Outcome }>();
  for (const r of decided)
    for (const c of r.decision!.checks)
      if (c.outcome !== "pass" && c.outcome !== "skipped") {
        const key = `${c.id} ${c.label}`;
        const prev = reasons.get(key);
        const outcome = prev && SEVERITY.indexOf(prev.outcome) > SEVERITY.indexOf(c.outcome) ? prev.outcome : c.outcome;
        reasons.set(key, { count: (prev?.count ?? 0) + 1, outcome });
      }

  const resolvedLoops = decided.filter((r) => r.resubmissionOf && finalStatus(r) === "approved").length;

  return {
    total: decided.length,
    byStatus,
    straightThroughRate: decided.length ? straight / decided.length : 0,
    avgDecisionSeconds: durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : 0,
    overrides: decided.filter((r) => r.override).length,
    topReasons: [...reasons.entries()].map(([label, v]) => ({ label, ...v })).sort((a, b) => b.count - a.count).slice(0, 6),
    resolvedLoops,
  };
}

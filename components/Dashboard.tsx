"use client";
// Dashboard. Every number comes from runs that actually happened in this app. Nothing is seeded.

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Run } from "@/lib/store";
import type { Metrics } from "@/lib/metrics";
import type { Outcome, Status } from "@/lib/types";
import { finalStatus } from "@/lib/store-shared";
import { Card, StatusBadge, STATUS_LABEL } from "./ui";

const STATUS_BAR: Record<Status, string> = {
  approved: "bg-emerald-500",
  pending_vendor: "bg-amber-400",
  pending_review: "bg-orange-500",
  rejected: "bg-rose-500",
};
const OUTCOME_BAR: Partial<Record<Outcome, string>> = { vendor: "bg-amber-400", review: "bg-orange-500", reject: "bg-rose-500" };
const OUTCOME_WORD: Partial<Record<Outcome, string>> = { vendor: "sent back to vendor", review: "sent to a person", reject: "rejected" };
const ORDER: Status[] = ["approved", "pending_vendor", "pending_review", "rejected"];

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-zinc-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-zinc-900">{value}</p>
      {note && <p className="mt-1 text-xs text-zinc-400">{note}</p>}
    </Card>
  );
}

export default function Dashboard() {
  const [data, setData] = useState<{ runs: Run[]; metrics: Metrics }>();
  const [filter, setFilter] = useState<Status | "all">("all");
  const router = useRouter();
  useEffect(() => { fetch("/api/runs").then((r) => r.json()).then(setData); }, []);

  if (!data) return <p className="text-sm text-zinc-500">Loading…</p>;
  const { runs, metrics: m } = data;
  const decided = runs.filter((r) => r.decision);

  if (decided.length === 0)
    return (
      <Card className="p-8 text-center">
        <h1 className="text-lg font-semibold">No runs yet</h1>
        <p className="mt-1 text-sm text-zinc-500">Every number on this dashboard is computed from real runs. Start with a test case.</p>
        <Link href="/new" className="mt-4 inline-block rounded-md bg-zinc-900 px-4 py-2 text-sm text-white">New submission</Link>
      </Card>
    );

  const open = m.byStatus.pending_vendor + m.byStatus.pending_review;
  const shown = decided.filter((r) => filter === "all" || finalStatus(r) === filter);
  const maxReason = Math.max(1, ...m.topReasons.map((r) => r.count));

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-xl font-semibold">Dashboard</h1>
          <p className="text-sm text-zinc-500">{m.total} decided runs. Computed live from the run history.</p>
        </div>
        <Link href="/new" className="rounded-md bg-zinc-900 px-4 py-2 text-sm text-white hover:bg-zinc-800">New submission</Link>
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
        <Tile label="Straight-through rate" value={`${Math.round(m.straightThroughRate * 100)}%`} note="Approved with no human touch" />
        <Tile label="Avg. time to decision" value={`${m.avgDecisionSeconds.toFixed(1)} s`} note="Submit to decision, incl. AI reading" />
        <Tile label="Open cases" value={String(open)} note={`${m.byStatus.pending_vendor} with vendor · ${m.byStatus.pending_review} in review`} />
        <Tile label="Resolved on resubmission" value={String(m.resolvedLoops)} note="Pending → approved after a fix" />
        <Tile label="Reviewer overrides" value={String(m.overrides)} note="Each with a written reason" />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_2fr]">
        <Card className="p-5">
          <h2 className="text-sm font-semibold">Outcomes</h2>
          <p className="mb-3 text-xs text-zinc-500">Where each decided run ended up</p>
          <div className="flex h-2.5 overflow-hidden rounded-full bg-zinc-100">
            {ORDER.filter((s) => m.byStatus[s] > 0).map((s) => (
              <div key={s} className={STATUS_BAR[s]} style={{ width: `${(m.byStatus[s] / Math.max(1, m.total)) * 100}%` }} title={`${STATUS_LABEL[s]}: ${m.byStatus[s]}`} />
            ))}
          </div>
          <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
            {ORDER.map((s) => (
              <li key={s} className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-zinc-700"><span className={`h-2 w-2 rounded-full ${STATUS_BAR[s]}`} />{STATUS_LABEL[s]}</span>
                <span className="tabular-nums text-zinc-500">{m.byStatus[s]}</span>
              </li>
            ))}
          </ul>

          <h2 className="mt-6 border-t border-zinc-100 pt-5 text-sm font-semibold">Why runs weren&apos;t approved</h2>
          <p className="mb-3 text-xs text-zinc-500">Checks that flagged, across all runs. Colour shows what each one did.</p>
          {m.topReasons.length === 0 ? <p className="text-xs text-zinc-500">Nothing flagged yet.</p> : (
            <ul className="space-y-2.5">
              {m.topReasons.map((r) => (
                <li key={r.label} className="text-xs" title={OUTCOME_WORD[r.outcome]}>
                  <div className="flex justify-between"><span className="text-zinc-700">{r.label}</span><span className="tabular-nums text-zinc-500">{r.count}</span></div>
                  <div className="mt-1 h-1.5 rounded-full bg-zinc-100"><div className={`h-1.5 rounded-full ${OUTCOME_BAR[r.outcome] ?? "bg-zinc-700"}`} style={{ width: `${(r.count / maxReason) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Runs</h2>
            <div className="flex gap-1 text-xs">
              {(["all", "approved", "pending_vendor", "pending_review", "rejected"] as const).map((s) => (
                <button key={s} type="button" onClick={() => setFilter(s)} className={`rounded-md px-2 py-1 ${filter === s ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-100"}`}>
                  {s === "all" ? `All (${decided.length})` : `${STATUS_LABEL[s]} (${m.byStatus[s]})`}
                </button>
              ))}
            </div>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="text-zinc-500">
              <tr><th className="py-1.5 font-normal">Vendor</th><th className="font-normal">Status</th><th className="font-normal">Reason</th><th className="font-normal">When</th></tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} onClick={() => router.push(`/runs/${r.id}`)} className="group cursor-pointer border-t border-zinc-100 align-top transition-colors hover:bg-zinc-50">
                  <td className="py-2 pr-3"><Link href={`/runs/${r.id}`} className="font-medium text-zinc-900 hover:underline">{r.submission.legalName || "Unnamed"}</Link>{r.resubmissionOf && <span className="ml-1 text-zinc-400">(resubmission)</span>}</td>
                  <td className="py-2 pr-3"><StatusBadge status={finalStatus(r)!} />{r.override && <span className="ml-1 text-zinc-400">overridden</span>}</td>
                  <td className="py-2 pr-3 text-zinc-600">{r.decision!.reason}</td>
                  <td className="whitespace-nowrap py-2 pr-1 text-zinc-500">{new Date(r.createdAt).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}<span className="ml-2 text-zinc-300 transition-colors group-hover:text-zinc-600">→</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </div>
  );
}

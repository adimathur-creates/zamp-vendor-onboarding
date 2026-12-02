"use client";
// A finished run, replayed: the full timeline, the decision card, and this vendor's history.

import { useEffect, useState } from "react";
import Link from "next/link";
import type { Run } from "@/lib/store";
import { finalStatus } from "@/lib/store-shared";
import { Card, StatusBadge } from "./ui";
import { DecisionCard, RunTimeline } from "./RunView";

type Data = { run: Run; history: Run[]; messages: { email: { subject: string; body: string }; note: string } | null };

export default function RunPage({ id }: { id: string }) {
  const [data, setData] = useState<Data>();
  const [error, setError] = useState("");
  useEffect(() => {
    fetch(`/api/runs/${id}`).then(async (r) => (r.ok ? setData(await r.json()) : setError((await r.json()).error)));
  }, [id]);

  if (error) return <p className="text-sm text-rose-700">{error}</p>;
  if (!data) return <p className="text-sm text-zinc-500">Loading…</p>;
  const { run, history, messages } = data;

  return (
    <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
      <RunTimeline submission={run.submission} docs={run.documents} decision={run.decision} revealed={5} />
      <div className="space-y-4">
        {run.decision ? (
          <DecisionCard runId={run.id} submission={run.submission} decision={run.decision} messages={messages} override={run.override}
            onOverride={(o) => setData({ ...data, run: { ...run, override: o } })} />
        ) : (
          <Card className="p-5 text-sm text-zinc-500">This run was started but not finished.</Card>
        )}
        <Card className="p-5">
          <h3 className="mb-3 text-sm font-semibold">Vendor history ({history.length} run{history.length > 1 ? "s" : ""})</h3>
          <ol className="space-y-2 text-xs">
            {[...history].reverse().map((h, i) => {
              const s = finalStatus(h);
              return (
                <li key={h.id} className="flex items-center justify-between gap-3">
                  <Link href={`/runs/${h.id}`} className={`hover:underline ${h.id === run.id ? "font-semibold" : ""}`}>
                    {i === 0 ? "First submission" : `Resubmission ${i}`} · {new Date(h.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                  </Link>
                  {s && <StatusBadge status={s} />}
                </li>
              );
            })}
          </ol>
          <p className="mt-3 text-xs text-zinc-400">Rules version {run.rulesVersion ?? "—"} · run {run.id.slice(0, 8)}</p>
        </Card>
      </div>
    </div>
  );
}

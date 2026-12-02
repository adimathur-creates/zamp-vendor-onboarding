"use client";
// The live run view: every step of the process as a timeline, then the decision card.
// Used both while a run is happening (steps light up as they finish) and to replay a finished run.

import { useState } from "react";
import Link from "next/link";
import type { CheckResult, Decision, DocSlot, Stage, Status, Submission } from "@/lib/types";
import type { DocRecord, Override } from "@/lib/store";
import { Card, StateDot, StateWord, StatusBadge, STATUS_HELP, STATUS_LABEL, worst, type StepState } from "./ui";
import { vendorEmail } from "@/lib/messages";

export type DocState = DocRecord | "running" | undefined;

const SLOT_TITLE: Record<DocSlot, string> = {
  gst_certificate: "Read GST certificate",
  bank_proof: "Read bank proof",
  pan_proof: "Read PAN proof",
};

const STAGES: { stage: Stage; title: string; what: string }[] = [
  { stage: "intake", title: "Intake checks", what: "Fields filled, right documents, readable scans" },
  { stage: "format", title: "Format checks", what: "PAN, GSTIN check digit, IFSC" },
  { stage: "cross_check", title: "Cross-checks", what: "Do the IDs, documents and bank name agree?" },
  { stage: "risk", title: "Risk checks", what: "GST registry, duplicate vendors, watchlist" },
];

const SOURCE_LABEL: Record<DocRecord["source"], string> = {
  ai: "Read by AI",
  stored_test_reading: "Stored reading for this known test file",
  unavailable: "Not read: AI reading switched off",
};
const sourceLabel = (d: DocRecord) => (d.source === "ai" && d.model ? `Read by ${d.model}` : SOURCE_LABEL[d.source]);

const RIGHT_TYPES: Record<DocSlot, string[]> = {
  gst_certificate: ["gst_certificate"],
  bank_proof: ["cancelled_cheque", "bank_letter"],
  pan_proof: ["pan_card", "incorporation_certificate"],
};

function docState(d: DocState): StepState {
  if (d === undefined) return "waiting";
  if (d === "running") return "running";
  if (d.unavailable) return "unavailable"; // the AI provider failed: not the vendor's fault
  if (d.confidence < 0.75) return "vendor"; // unreadable or unclear
  return RIGHT_TYPES[d.slot].includes(d.detectedType) ? "pass" : "vendor"; // wrong document in this slot
}

function Step({ state, title, sub, ms, children, defaultOpen = false }: { state: StepState; title: string; sub?: string; ms?: number; children?: React.ReactNode; defaultOpen?: boolean }) {
  // Flagged stages open by themselves; once the person clicks, their choice wins.
  const [choice, setChoice] = useState<boolean | null>(null);
  const open = choice ?? defaultOpen;
  const setOpen = (v: boolean) => setChoice(v);
  const clickable = Boolean(children) && state !== "waiting" && state !== "running";
  return (
    <li className="relative pl-6">
      <span className="absolute left-0 top-0"><StateDot state={state} /></span>
      <button type="button" disabled={!clickable} onClick={() => setOpen(!open)} className={`w-full text-left ${clickable ? "cursor-pointer" : "cursor-default"}`}>
        <div className="flex items-baseline justify-between gap-4">
          <span className={`text-sm font-medium ${state === "waiting" ? "text-zinc-400" : "text-zinc-900"}`}>{title}</span>
          <span className="flex items-baseline gap-3">
            {ms !== undefined && <span className="font-mono text-xs text-zinc-400">{ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`}</span>}
            <StateWord state={state} />
            {clickable && <span className="text-xs text-zinc-400">{open ? "Hide" : "Details"}</span>}
          </span>
        </div>
        {sub && <p className="text-xs text-zinc-500">{sub}</p>}
      </button>
      {open && clickable && <div className="mt-2 mb-1 rounded-lg bg-zinc-50 p-3 text-xs leading-relaxed text-zinc-700">{children}</div>}
    </li>
  );
}

function CheckList({ checks }: { checks: CheckResult[] }) {
  return (
    <ul className="space-y-2">
      {checks.map((c) => (
        <li key={c.id} className="flex gap-2">
          <StateDot state={c.outcome} />
          <div>
            <span className="font-medium text-zinc-900">{c.id} {c.label}</span> <StateWord state={c.outcome} />
            <p>{c.evidence}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function DocDetail({ d }: { d: DocRecord }) {
  return (
    <div className="space-y-1">
      <p><span className="text-zinc-500">File:</span> {d.fileName} · {(d.fileSize / 1024).toFixed(0)} KB · sha256 {d.fileHash.slice(0, 12)}…</p>
      <p><span className="text-zinc-500">Source:</span> {sourceLabel(d)}</p>
      <p><span className="text-zinc-500">Looks like:</span> {d.detectedType.replace(/_/g, " ")} · confidence {Math.round(d.confidence * 100)}%</p>
      {Object.keys(d.fields).length > 0 && (
        <table className="mt-1">
          <tbody>
            {Object.entries(d.fields).map(([k, v]) => (
              <tr key={k}><td className="pr-4 text-zinc-500">{k}</td><td className="font-mono">{v}</td></tr>
            ))}
          </tbody>
        </table>
      )}
      {d.note && <p className="text-sky-800">{d.note}</p>}
      {d.error && <p className={d.unavailable ? "text-sky-800" : "text-amber-700"}>{d.unavailable ? `Not the vendor's fault: ${d.error}` : d.error}</p>}
    </div>
  );
}

export function RunTimeline({ submission, docs, decision, revealed }: { submission: Submission; docs: Partial<Record<DocSlot, DocState>>; decision?: Decision; revealed: number }) {
  return (
    <Card className="p-5">
      <h2 className="mb-4 text-sm font-semibold text-zinc-900">Run · {submission.legalName || "Unnamed vendor"}</h2>
      <ol className="space-y-4 border-l border-zinc-100">
        <Step state="pass" title="Receive submission" sub={`${submission.entityType.replace(/_/g, " ")} · ${submission.state || "no state"} · PAN ${submission.pan || "—"} · GSTIN ${submission.gstin || "—"}`} />
        {(Object.keys(SLOT_TITLE) as DocSlot[]).map((slot) => {
          const d = docs[slot];
          return (
            <Step key={slot} state={docState(d)} title={SLOT_TITLE[slot]} sub={typeof d === "object" ? `${d.fileName} · ${sourceLabel(d)} · ${Math.round(d.confidence * 100)}% confidence` : d === "running" ? "AI is reading the document…" : "AI reads the document: type, fields, confidence"} ms={typeof d === "object" ? d.durationMs : undefined} defaultOpen={typeof d === "object" && d.confidence < 0.75}>
              {typeof d === "object" && <DocDetail d={d} />}
            </Step>
          );
        })}
        {STAGES.map((s, i) => {
          const checks = decision?.checks.filter((c) => c.stage === s.stage) ?? [];
          const shown = decision && revealed > i;
          const state: StepState = !decision ? "waiting" : shown ? worst(checks.map((c) => c.outcome)) : revealed === i ? "running" : "waiting";
          return (
            <Step key={s.stage} state={state} title={s.title} sub={`${s.what} · ${checks.length || ""} rules`} defaultOpen={shown && state !== "pass" && state !== "skipped"}>
              <CheckList checks={checks} />
            </Step>
          );
        })}
        <Step state={decision && revealed >= STAGES.length ? (worst(decision.checks.map((c) => c.outcome))) : "waiting"} title="Decision" sub="Decision table: most severe outcome wins. No AI in this step." />
      </ol>
    </Card>
  );
}

export function DecisionCard({ runId, submission, decision, messages: systemMessages, override, onOverride }: {
  runId: string;
  submission: Submission;
  decision: Decision;
  messages: { email: { subject: string; body: string }; note: string } | null;
  override?: Override;
  onOverride?: (o: Override) => void;
}) {
  const [tab, setTab] = useState<"email" | "note">("email");
  const [copied, setCopied] = useState(false);
  const status = override?.status ?? decision.status;
  // After a reviewer override, the vendor email must match the new outcome, and the note records who changed it.
  const messages = systemMessages && override
    ? {
        email: vendorEmail(submission, { ...decision, status: override.status }),
        note: `Outcome changed by a reviewer: ${STATUS_LABEL[decision.status]} → ${STATUS_LABEL[override.status]}. Reason: ${override.reason}\n\nOriginal system decision:\n${systemMessages.note}`,
      }
    : systemMessages;
  const flagged = decision.checks.filter((c) => c.outcome !== "pass" && c.outcome !== "skipped");

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <StatusBadge status={status} big />
        <span className="text-xs text-zinc-500">{override ? `Set by a reviewer. The system said ${STATUS_LABEL[decision.status]}.` : STATUS_HELP[status]}</span>
      </div>
      {override && (
        <p className="mt-3 rounded-lg bg-sky-50 p-3 text-xs text-sky-900">
          Changed by a reviewer from <b>{decision.status.replace("_", " ")}</b>: “{override.reason}”
        </p>
      )}
      <p className="mt-3 text-sm text-zinc-800">{override ? <span className="text-zinc-500">System decision: </span> : null}{decision.reason}</p>
      {flagged.length > 0 && (
        <ul className="mt-3 space-y-2 border-t border-zinc-100 pt-3">
          {flagged.map((c) => (
            <li key={c.id} className="flex gap-2 text-xs text-zinc-700">
              <StateDot state={c.outcome} />
              <span><b className="text-zinc-900">{c.id} {c.label}.</b> {c.evidence}</span>
            </li>
          ))}
        </ul>
      )}

      {messages && (
        <div className="mt-4 border-t border-zinc-100 pt-4">
          <div className="mb-2 flex gap-1 text-xs">
            {(["email", "note"] as const).map((t) => (
              <button key={t} type="button" onClick={() => setTab(t)} className={`rounded-md px-2.5 py-1 ${tab === t ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-100"}`}>
                {t === "email" ? "Draft email to vendor" : "Internal note"}
              </button>
            ))}
          </div>
          {tab === "email" ? (
            <div className="rounded-lg bg-zinc-50 p-3 text-xs">
              <p className="mb-2 font-medium text-zinc-900">Subject: {messages.email.subject}</p>
              <pre className="whitespace-pre-wrap font-sans text-zinc-700">{messages.email.body}</pre>
              <div className="mt-3 flex items-center gap-3">
                <button type="button" className="rounded-md bg-zinc-900 px-3 py-1.5 text-white" onClick={() => { navigator.clipboard?.writeText(`Subject: ${messages.email.subject}\n\n${messages.email.body}`); setCopied(true); }}>
                  {copied ? "Copied" : "Copy email"}
                </button>
                <span className="text-zinc-500">A person sends it. Nothing goes out automatically.</span>
              </div>
              {(status === "pending_review" || status === "rejected") && (
                <p className="mt-2 text-zinc-500">Deliberately neutral: the vendor isn&apos;t told which check flagged them (avoids tipping off).</p>
              )}
            </div>
          ) : (
            <pre className="whitespace-pre-wrap rounded-lg bg-zinc-50 p-3 font-sans text-xs text-zinc-700">{messages.note}</pre>
          )}
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2 border-t border-zinc-100 pt-4">
        {decision.status === "pending_vendor" && (
          <Link href={`/new?resubmit=${runId}`} className="rounded-md border border-zinc-300 px-3 py-1.5 text-xs text-zinc-800 hover:bg-zinc-50">
            Vendor resubmits →
          </Link>
        )}
        {onOverride && <OverrideForm runId={runId} current={status} onDone={onOverride} />}
      </div>
    </Card>
  );
}

function OverrideForm({ runId, current, onDone }: { runId: string; current: Status; onDone: (o: Override) => void }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<Status>(current === "approved" ? "pending_review" : "approved");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  if (!open)
    return <button type="button" onClick={() => setOpen(true)} className="rounded-md border border-zinc-300 px-3 py-1.5 text-xs text-zinc-800 hover:bg-zinc-50">Reviewer: change outcome</button>;
  return (
    <form
      className="w-full space-y-2 rounded-lg bg-zinc-50 p-3 text-xs"
      onSubmit={async (e) => {
        e.preventDefault();
        const res = await fetch(`/api/runs/${runId}/override`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ status, reason }) });
        const data = await res.json();
        if (!res.ok) return setError(data.error);
        onDone(data.override);
        setOpen(false);
      }}
    >
      <p className="font-medium text-zinc-900">Change the outcome (kept in the audit trail)</p>
      <select value={status} onChange={(e) => setStatus(e.target.value as Status)} className="rounded-md border border-zinc-300 bg-white px-2 py-1">
        <option value="approved">Approved</option>
        <option value="pending_vendor">Pending · vendor</option>
        <option value="pending_review">Pending · review</option>
        <option value="rejected">Rejected</option>
      </select>
      <textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why? e.g. Called the vendor; Rakesh Kumar is the director and the account is being moved to the company's name." className="block h-16 w-full rounded-md border border-zinc-300 bg-white p-2" />
      {error && <p className="text-rose-700">{error}</p>}
      <div className="flex gap-2">
        <button className="rounded-md bg-zinc-900 px-3 py-1.5 text-white">Save change</button>
        <button type="button" onClick={() => setOpen(false)} className="px-2 text-zinc-600">Cancel</button>
      </div>
    </form>
  );
}

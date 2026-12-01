// Small shared pieces: status badge, outcome icon, labels. One colour per meaning, used everywhere.
import type { Outcome, Status } from "@/lib/types";

export const STATUS_LABEL: Record<Status, string> = {
  approved: "Approved",
  pending_vendor: "Pending · vendor",
  pending_review: "Pending · review",
  rejected: "Rejected",
};

export const STATUS_HELP: Record<Status, string> = {
  approved: "Every check passed. No one needs to act.",
  pending_vendor: "Something the vendor can fix. A drafted email lists exactly what.",
  pending_review: "Unclear or risky. A person decides, with all the evidence below.",
  rejected: "A definite fail, recorded as fact (not a judgment).",
};

const STATUS_STYLE: Record<Status, string> = {
  approved: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  pending_vendor: "bg-amber-50 text-amber-800 ring-amber-200",
  pending_review: "bg-orange-50 text-orange-800 ring-orange-200",
  rejected: "bg-rose-50 text-rose-800 ring-rose-200",
};

export function StatusBadge({ status, big = false }: { status: Status; big?: boolean }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full ring-1 ring-inset font-medium ${STATUS_STYLE[status]} ${big ? "px-3 py-1 text-base" : "px-2 py-0.5 text-xs"}`}>
      {STATUS_LABEL[status]}
    </span>
  );
}

export type StepState = "waiting" | "running" | "unavailable" | Outcome;

const DOT: Record<StepState, string> = {
  waiting: "bg-zinc-200",
  running: "bg-sky-500 animate-pulse",
  unavailable: "bg-sky-300",
  pass: "bg-emerald-500",
  vendor: "bg-amber-500",
  review: "bg-orange-500",
  reject: "bg-rose-500",
  skipped: "bg-zinc-300",
};

const WORD: Record<StepState, string> = {
  waiting: "Waiting",
  running: "Running…",
  unavailable: "AI busy · retry",
  pass: "Passed",
  vendor: "Vendor to fix",
  review: "Needs review",
  reject: "Failed",
  skipped: "Skipped",
};

export function StateDot({ state }: { state: StepState }) {
  return <span className={`mt-1.5 inline-block h-2.5 w-2.5 shrink-0 rounded-full ${DOT[state]}`} />;
}

export function StateWord({ state }: { state: StepState }) {
  return <span className="text-xs text-zinc-500">{WORD[state]}</span>;
}

/** Worst outcome among a set, for rolling checks up into one stage dot. */
export function worst(outcomes: Outcome[]): Outcome {
  for (const o of ["reject", "review", "vendor", "pass"] as Outcome[]) if (outcomes.includes(o)) return o;
  return "skipped";
}

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-xl border border-zinc-200 bg-white ${className}`}>{children}</div>;
}

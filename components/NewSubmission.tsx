"use client";
// The vendor form, then the live run on the same screen.
// Order of work: create the run -> read the 3 documents in parallel (each lights up when done)
// -> run the 15 rules -> reveal the stages one by one -> decision card.

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { Decision, DocSlot, EntityType, Submission } from "@/lib/types";
import type { Override } from "@/lib/store";
import { Card } from "./ui";
import { DecisionCard, RunTimeline, type DocState } from "./RunView";

const SLOTS: { slot: DocSlot; label: string; hint: string }[] = [
  { slot: "gst_certificate", label: "GST registration certificate", hint: "PDF, JPG or PNG · up to 4 MB" },
  { slot: "bank_proof", label: "Cancelled cheque or bank letter", hint: "PDF, JPG or PNG · up to 4 MB" },
  { slot: "pan_proof", label: "PAN card or certificate of incorporation", hint: "PDF, JPG or PNG · up to 4 MB" },
];

const ENTITY: { value: EntityType; label: string }[] = [
  { value: "private_limited", label: "Private limited company" },
  { value: "public_limited", label: "Public limited company" },
  { value: "llp", label: "LLP" },
  { value: "partnership", label: "Partnership firm" },
  { value: "proprietorship", label: "Sole proprietorship" },
  { value: "trust", label: "Trust" },
];

const STATES = ["Karnataka", "Maharashtra", "Tamil Nadu", "Telangana", "Delhi", "Gujarat", "Kerala", "West Bengal", "Uttar Pradesh", "Haryana", "Rajasthan", "Andhra Pradesh"];

const EMPTY: Submission = {
  legalName: "", entityType: "private_limited", country: "India", address: "", state: "Karnataka", pan: "", gstin: "",
  bankAccountNumber: "", ifsc: "", bankAccountHolder: "", contactEmail: "",
};

interface TestCase { id: string; title: string; why: string; expected: string; submission: Submission; docs: Record<DocSlot, string> }
type Messages = { email: { subject: string; body: string }; note: string };

export default function NewSubmission() {
  const params = useSearchParams();
  const resubmitOf = params.get("resubmit");
  const [cases, setCases] = useState<TestCase[]>([]);
  const [caseId, setCaseId] = useState("");
  const [form, setForm] = useState<Submission>(EMPTY);
  const [files, setFiles] = useState<Partial<Record<DocSlot, File>>>({});
  const [phase, setPhase] = useState<"form" | "running" | "done">("form");
  const [runId, setRunId] = useState("");
  const [docs, setDocs] = useState<Partial<Record<DocSlot, DocState>>>({});
  const [decision, setDecision] = useState<Decision>();
  const [messages, setMessages] = useState<Messages | null>(null);
  const [override, setOverride] = useState<Override>();
  const [revealed, setRevealed] = useState(0);
  const [error, setError] = useState("");
  const [waiting, setWaiting] = useState<DocSlot[]>([]);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    fetch("/api/cases").then((r) => r.json()).then(setCases).catch(() => {});
    if (resubmitOf)
      fetch(`/api/runs/${resubmitOf}`).then((r) => r.json()).then((d) => d.run && setForm(d.run.submission));
  }, [resubmitOf]);

  async function loadCase(id: string) {
    setCaseId(id);
    const c = cases.find((x) => x.id === id);
    if (!c) return;
    setForm(c.submission);
    const loaded: Partial<Record<DocSlot, File>> = {};
    for (const { slot } of SLOTS) {
      const blob = await fetch(c.docs[slot]).then((r) => r.blob());
      loaded[slot] = new File([blob], `${slot}.pdf`, { type: "application/pdf" });
    }
    setFiles(loaded);
  }

  const set = (k: keyof Submission) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setPhase("running");
    setDocs({});
    setDecision(undefined);
    setRevealed(0);

    const res = await fetch("/api/runs", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ submission: form, testCaseId: caseId || undefined, resubmissionOf: resubmitOf || undefined }),
    });
    const run = await res.json();
    if (!res.ok) { setError(run.error); setPhase("form"); return; }
    setRunId(run.id);

    await readSlots(run.id, SLOTS.map((x) => x.slot));
    await decideIfReady(run.id);
  }

  /** Read the given documents at the same time; each step lights up as soon as its own reading finishes. */
  async function readSlots(id: string, slots: DocSlot[]): Promise<DocSlot[]> {
    const busy: DocSlot[] = [];
    await Promise.all(
      slots.map(async (slot) => {
        const f = files[slot];
        if (!f) { setDocs((d) => ({ ...d, [slot]: undefined })); return; }
        setDocs((d) => ({ ...d, [slot]: "running" }));
        const body = new FormData();
        body.append("file", f);
        const r = await fetch(`/api/runs/${id}/documents/${slot}`, { method: "POST", body });
        const rec = await r.json().catch(() => ({ error: "No response from the server." }));
        if (!r.ok) {
          setDocs((d) => ({ ...d, [slot]: { slot, detectedType: "unknown", confidence: 0, fields: {}, fileName: f.name, fileSize: f.size, fileHash: "", source: "unavailable", durationMs: 0, error: rec.error, unavailable: r.status >= 500 } }));
          if (r.status >= 500) busy.push(slot);
          return;
        }
        if (rec.unavailable) busy.push(slot);
        setDocs((d) => ({ ...d, [slot]: rec }));
      }),
    );
    setWaiting(busy);
    return busy;
  }

  async function retryBusy() {
    setRetrying(true);
    const still = await readSlots(runId, waiting);
    setRetrying(false);
    if (still.length === 0) await decideIfReady(runId);
  }

  async function decideIfReady(id: string) {
    const r = await fetch(`/api/runs/${id}/evaluate`, { method: "POST" });
    if (r.status === 409) return; // some documents are waiting for a retry; the retry card is showing
    const ev = await r.json();
    setDecision(ev.run.decision);
    setMessages(ev.messages);
    // The rules run in milliseconds. The view reveals the 4 stages one by one so a person can follow them.
    for (let i = 1; i <= 5; i++) { await new Promise((res) => setTimeout(res, 300)); setRevealed(i); }
    window.history.replaceState(null, "", `/runs/${id}`);
    setPhase("done");
  }

  if (phase !== "form")
    return (
      <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <RunTimeline submission={form} docs={docs} decision={decision} revealed={revealed} />
        <div className="space-y-4">
          {decision && phase === "done" ? (
            <DecisionCard runId={runId} submission={form} decision={decision} messages={messages} override={override} onOverride={setOverride} />
          ) : waiting.length > 0 && !retrying ? (
            <Card className="space-y-3 border-sky-200 p-5">
              <p className="text-sm font-semibold text-zinc-900">The AI reader isn&apos;t available right now</p>
              <p className="text-xs text-zinc-600">
                The AI model didn&apos;t read {waiting.length} document{waiting.length > 1 ? "s" : ""}, even after trying backup models.
                Nothing has been decided, and the vendor won&apos;t be asked to re-upload: this is our outage, not their mistake.
              </p>
              <button type="button" onClick={retryBusy} className="rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white">Retry reading</button>
            </Card>
          ) : (
            <Card className="p-5 text-sm text-zinc-500">{retrying ? "Retrying the documents that didn't get read…" : "Reading documents and running the rules…"}</Card>
          )}
          {phase === "done" && (
            <a href="/new" className="text-xs text-zinc-600 underline">Start another submission</a>
          )}
        </div>
      </div>
    );

  const field = (k: keyof Submission, label: string, ph = "", mono = false) => (
    <label className="block">
      <span className="text-xs font-medium text-zinc-700">{label}</span>
      <input value={form[k]} onChange={set(k)} placeholder={ph} className={`mt-1 block w-full rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-sm ${mono ? "font-mono uppercase" : ""}`} />
    </label>
  );

  return (
    <form onSubmit={submit} className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">{resubmitOf ? "Vendor resubmission" : "New vendor submission"}</h1>
          <p className="text-sm text-zinc-500">Fill the form and upload three documents, or load one of the test cases.</p>
        </div>
        <label className="text-xs">
          <span className="font-medium text-zinc-700">Load a test case</span>
          <select value={caseId} onChange={(e) => loadCase(e.target.value)} className="mt-1 block w-80 rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm">
            <option value="">Choose…</option>
            {cases.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
        </label>
      </div>
      {caseId && <p className="rounded-lg bg-sky-50 p-3 text-xs text-sky-900">{cases.find((c) => c.id === caseId)?.why}</p>}
      {resubmitOf && <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">Resubmitting for the same vendor. Replace the documents that were asked for; every check runs again.</p>}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-3 p-5">
          <h2 className="text-sm font-semibold">Business details</h2>
          {field("legalName", "Legal name", "Northwind Logistics Private Limited")}
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-medium text-zinc-700">Entity type</span>
              <select value={form.entityType} onChange={set("entityType")} className="mt-1 block w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm">
                {ENTITY.map((e) => <option key={e.value} value={e.value}>{e.label}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-zinc-700">State</span>
              <select value={form.state} onChange={set("state")} className="mt-1 block w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm">
                {(STATES.includes(form.state) ? STATES : [form.state, ...STATES]).map((s) => <option key={s}>{s}</option>)}
              </select>
            </label>
          </div>
          {field("address", "Registered address")}
          <div className="grid grid-cols-2 gap-3">
            {field("pan", "PAN", "ABCDE1234F", true)}
            {field("gstin", "GSTIN", "29ABCDE1234F1Z5", true)}
          </div>
          {field("contactEmail", "Contact email", "accounts@vendor.com")}
        </Card>

        <div className="space-y-6">
          <Card className="space-y-3 p-5">
            <h2 className="text-sm font-semibold">Bank details</h2>
            {field("bankAccountHolder", "Account holder name")}
            <div className="grid grid-cols-2 gap-3">
              {field("bankAccountNumber", "Account number", "", true)}
              {field("ifsc", "IFSC", "HDFC0001234", true)}
            </div>
          </Card>
          <Card className="space-y-3 p-5">
            <h2 className="text-sm font-semibold">Documents</h2>
            {SLOTS.map(({ slot, label, hint }) => (
              <label key={slot} className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-dashed px-3 py-2.5 hover:bg-zinc-50 ${files[slot] ? "border-emerald-300 bg-emerald-50/40" : "border-zinc-300"}`}>
                <span>
                  <span className="block text-xs font-medium text-zinc-800">{label}</span>
                  <span className="block text-xs text-zinc-500">{files[slot] ? `${files[slot]!.name} · ${(files[slot]!.size / 1024).toFixed(0)} KB` : hint}</span>
                </span>
                <span className="shrink-0 rounded-md bg-zinc-100 px-2.5 py-1 text-xs text-zinc-700">{files[slot] ? "Replace" : "Choose file"}</span>
                <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={(e) => setFiles({ ...files, [slot]: e.target.files?.[0] })} className="sr-only" />
              </label>
            ))}
          </Card>
        </div>
      </div>

      {error && <p className="text-sm text-rose-700">{error}</p>}
      <div className="flex items-center gap-4">
        <button className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800">Run onboarding checks</button>
        <span className="text-xs text-zinc-500">AI reads the documents. 15 written rules decide.</span>
      </div>
    </form>
  );
}

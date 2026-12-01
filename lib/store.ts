// Run history. Every submission becomes a "run": the form, what was read from each document,
// every check with its evidence, the decision, the rule version and how long it took.
// That is the audit trail, and the dashboard is computed from it.
//
// Two places it can live, same functions either way:
//   - Supabase (when SUPABASE_URL and SUPABASE_SECRET_KEY are set): the hosted app.
//   - JSON files in data/runs: local development with no setup.
//
// Each document is saved separately from the run. The three documents are read at the same time,
// and saving them into one record would let one overwrite another.

import { mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Decision, DocSlot, ExtractedDoc, Status, Submission } from "./types";

export type ReadingSource = "ai" | "stored_test_reading" | "unavailable";

export interface DocRecord extends ExtractedDoc {
  fileName: string;
  fileSize: number;
  fileHash: string; // sha-256, so we can prove which file was read without storing it
  source: ReadingSource;
  durationMs: number;
  error?: string;
  model?: string; // which AI model read it, when source is "ai"
  unavailable?: boolean; // the AI provider failed (busy/timeout): not the document's or the vendor's fault
  note?: string; // shown on screen, e.g. why a stored reading was used
}

export interface Override {
  status: Status;
  reason: string;
  at: string;
}

export interface Run {
  id: string;
  vendorKey: string; // groups resubmissions by the same vendor
  createdAt: string;
  completedAt?: string;
  submission: Submission;
  documents: Partial<Record<DocSlot, DocRecord>>;
  decision?: Decision;
  rulesVersion?: string;
  testCaseId?: string;
  resubmissionOf?: string;
  override?: Override;
  visitor?: string; // hashed IP, only to limit how many runs one visitor can start
}

export { finalStatus } from "./store-shared";
export const vendorKeyFor = (s: Submission) => (s.gstin || s.pan || s.legalName).trim().toUpperCase();

// ---------------------------------------------------------------- which backend

let sb: SupabaseClient | null | undefined;
function supabase(): SupabaseClient | null {
  if (sb !== undefined) return sb;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  sb = url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
  return sb;
}
export const storageMode = () => (supabase() ? "supabase" : "files");

const RUNS = "vo_runs";
const DOCS = "vo_documents";
const withoutDocs = (r: Run) => ({ ...r, documents: {} });

// ---------------------------------------------------------------- file backend (local)

// On Vercel without Supabase, only /tmp is writable (and it is wiped often). Supabase is the real home.
const DIR = process.env.RUNS_DIR ?? (process.env.VERCEL ? "/tmp/runs" : join(process.cwd(), "data", "runs"));
const ensure = () => existsSync(DIR) || mkdirSync(DIR, { recursive: true });
const safe = (id: string) => id.replace(/[^a-zA-Z0-9-]/g, "");
const runFile = (id: string) => join(DIR, `${safe(id)}.json`);
const docFile = (id: string, slot: DocSlot) => join(DIR, `${safe(id)}.${slot}.doc.json`);
const readJson = <T>(p: string): T | undefined => {
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return undefined;
  }
};
const SLOTS: DocSlot[] = ["gst_certificate", "bank_proof", "pan_proof"];
function fileDocs(id: string) {
  const docs: Partial<Record<DocSlot, DocRecord>> = {};
  for (const s of SLOTS) {
    const d = readJson<DocRecord>(docFile(id, s));
    if (d) docs[s] = d;
  }
  return docs;
}

// ---------------------------------------------------------------- the functions the app uses

export async function createRun(submission: Submission, extra: Partial<Run> = {}): Promise<Run> {
  const run: Run = { id: randomUUID(), vendorKey: vendorKeyFor(submission), createdAt: new Date().toISOString(), submission, documents: {}, ...extra };
  await saveRun(run);
  return run;
}

/** Saves the run itself. Documents are saved separately with saveDocument. */
export async function saveRun(run: Run): Promise<void> {
  const db = supabase();
  if (db) {
    const { error } = await db.from(RUNS).upsert({ id: run.id, vendor_key: run.vendorKey, created_at: run.createdAt, data: withoutDocs(run) });
    if (error) throw new Error(`Could not save run: ${error.message}`);
    return;
  }
  ensure();
  writeFileSync(runFile(run.id), JSON.stringify(withoutDocs(run), null, 2));
}

export async function saveDocument(runId: string, slot: DocSlot, doc: DocRecord): Promise<void> {
  const db = supabase();
  if (db) {
    const { error } = await db.from(DOCS).upsert({ run_id: runId, slot, data: doc });
    if (error) throw new Error(`Could not save document: ${error.message}`);
    return;
  }
  ensure();
  writeFileSync(docFile(runId, slot), JSON.stringify(doc, null, 2));
}

export async function getRun(id: string): Promise<Run | undefined> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return undefined;
  const db = supabase();
  if (db) {
    const [{ data: run }, { data: docs }] = await Promise.all([
      db.from(RUNS).select("data").eq("id", id).maybeSingle(),
      db.from(DOCS).select("slot, data").eq("run_id", id),
    ]);
    if (!run) return undefined;
    const r = run.data as Run;
    r.documents = Object.fromEntries((docs ?? []).map((d) => [d.slot, d.data]));
    return r;
  }
  const r = readJson<Run>(runFile(id));
  if (r) r.documents = fileDocs(id);
  return r;
}

export async function listRuns(limit = 500): Promise<Run[]> {
  const db = supabase();
  if (db) {
    const { data: runs, error } = await db.from(RUNS).select("id, data").order("created_at", { ascending: false }).limit(limit);
    if (error) throw new Error(`Could not load runs: ${error.message}`);
    const ids = (runs ?? []).map((r) => r.id);
    const { data: docs } = ids.length ? await db.from(DOCS).select("run_id, slot, data").in("run_id", ids) : { data: [] };
    return (runs ?? []).map((row) => {
      const r = row.data as Run;
      r.documents = Object.fromEntries((docs ?? []).filter((d) => d.run_id === row.id).map((d) => [d.slot, d.data]));
      return r;
    });
  }
  ensure();
  return readdirSync(DIR)
    .filter((f) => f.endsWith(".json") && !f.endsWith(".doc.json"))
    .map((f) => {
      const r = JSON.parse(readFileSync(join(DIR, f), "utf8")) as Run;
      r.documents = fileDocs(r.id);
      return r;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

/** How many runs this visitor started in the last few minutes (protects the free AI quota on a public link). */
export async function recentRunsByVisitor(visitor: string, minutes: number): Promise<number> {
  const since = new Date(Date.now() - minutes * 60_000).toISOString();
  const db = supabase();
  if (db) {
    const { count } = await db.from(RUNS).select("id", { count: "exact", head: true }).gte("created_at", since).eq("data->>visitor", visitor);
    return count ?? 0;
  }
  return (await listRuns()).filter((r) => r.visitor === visitor && r.createdAt >= since).length;
}

export async function listVendorHistory(vendorKey: string): Promise<Run[]> {
  const db = supabase();
  if (db) {
    const { data } = await db.from(RUNS).select("data").eq("vendor_key", vendorKey).order("created_at", { ascending: false });
    return (data ?? []).map((d) => d.data as Run);
  }
  return (await listRuns()).filter((r) => r.vendorKey === vendorKey);
}

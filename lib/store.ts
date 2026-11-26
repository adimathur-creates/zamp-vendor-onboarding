// Run history. Every submission becomes a "run": the form, what was read from each document,
// every check with its evidence, the decision, the rule version and how long it took.
// That is the audit trail, and the dashboard is computed from it.
//
// This version saves runs as JSON files (data/runs locally). The same functions will later
// point at Supabase so the history survives on the hosted link. Nothing else needs to change.

import { mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { Decision, DocSlot, ExtractedDoc, Status, Submission } from "./types";

export type ReadingSource = "claude" | "stored_test_reading" | "unavailable";

export interface DocRecord extends ExtractedDoc {
  fileName: string;
  fileSize: number;
  fileHash: string; // sha-256, so we can prove which file was read without storing it
  source: ReadingSource;
  durationMs: number;
  error?: string;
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
}

const DIR = process.env.RUNS_DIR ?? (process.env.VERCEL ? "/tmp/runs" : join(process.cwd(), "data", "runs"));
const ensure = () => existsSync(DIR) || mkdirSync(DIR, { recursive: true });
const file = (id: string) => join(DIR, `${id.replace(/[^a-zA-Z0-9-]/g, "")}.json`);

export const vendorKeyFor = (s: Submission) => (s.gstin || s.pan || s.legalName).trim().toUpperCase();

export function createRun(submission: Submission, extra: Partial<Run> = {}): Run {
  ensure();
  const run: Run = { id: randomUUID(), vendorKey: vendorKeyFor(submission), createdAt: new Date().toISOString(), submission, documents: {}, ...extra };
  saveRun(run);
  return run;
}

export function saveRun(run: Run) {
  ensure();
  writeFileSync(file(run.id), JSON.stringify(run, null, 2));
}

export function getRun(id: string): Run | undefined {
  try {
    return JSON.parse(readFileSync(file(id), "utf8"));
  } catch {
    return undefined;
  }
}

export function listRuns(): Run[] {
  ensure();
  return readdirSync(DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(join(DIR, f), "utf8")) as Run)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** The status that counts: a reviewer's override if there is one, otherwise the system's decision. */
export { finalStatus } from "./store-shared";

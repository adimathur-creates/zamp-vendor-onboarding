// Loads the test cases from data/cases so the tests, the report and (later) the app's
// "Load test case" menu all use exactly the same inputs.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Extraction, ReferenceData, Status, Submission } from "./types";

const ROOT = join(process.cwd(), "data");
const read = <T>(p: string): T => JSON.parse(readFileSync(p, "utf8"));

export interface TestCase {
  id: string;
  title: string;
  why: string;
  expected: Status;
  submission: Submission;
  extraction: Extraction;
}

export const loadReference = () => read<ReferenceData>(join(ROOT, "reference.json"));

export function loadCases(): TestCase[] {
  const dir = join(ROOT, "cases");
  return readdirSync(dir).sort().map((id) => {
    const exp = read<{ status: Status; title: string; why: string }>(join(dir, id, "expected.json"));
    return {
      id,
      title: exp.title,
      why: exp.why,
      expected: exp.status,
      submission: read<Submission>(join(dir, id, "submission.json")),
      extraction: read<Extraction>(join(dir, id, "extraction.json")),
    };
  });
}

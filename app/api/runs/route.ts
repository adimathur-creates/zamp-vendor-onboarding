import { createRun, getRun, listRuns } from "@/lib/store";
import { computeMetrics } from "@/lib/metrics";
import { bad, parseSubmission } from "@/lib/api";


/** List all runs plus dashboard metrics. */
export async function GET() {
  const runs = await listRuns();
  return Response.json({ runs, metrics: computeMetrics(runs) });
}

/** Start a run from the form. Documents are sent next, one per request. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body) return bad("Expected a JSON body.");
  const submission = parseSubmission(body.submission);
  if (typeof submission === "string") return bad(`Invalid form: ${submission}`);
  const resubmissionOf = typeof body.resubmissionOf === "string" && (await getRun(body.resubmissionOf)) ? body.resubmissionOf : undefined;
  const testCaseId = typeof body.testCaseId === "string" ? body.testCaseId : undefined;
  return Response.json(await createRun(submission, { resubmissionOf, testCaseId }));
}

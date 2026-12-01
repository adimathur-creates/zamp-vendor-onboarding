import { createHash } from "node:crypto";
import { createRun, getRun, listRuns, recentRunsByVisitor } from "@/lib/store";
import { computeMetrics } from "@/lib/metrics";
import { bad, parseSubmission } from "@/lib/api";


/** List all runs plus dashboard metrics. */
export async function GET() {
  const runs = await listRuns();
  return Response.json({ runs, metrics: computeMetrics(runs) });
}

const LIMIT = 20; // runs per visitor
const WINDOW_MIN = 10; // per this many minutes

/** Start a run from the form. Documents are sent next, one per request. */
export async function POST(req: Request) {
  const ip = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  const visitor = createHash("sha256").update(`vo:${ip}`).digest("hex").slice(0, 16);
  if ((await recentRunsByVisitor(visitor, WINDOW_MIN)) >= LIMIT)
    return bad(`You've started ${LIMIT} runs in ${WINDOW_MIN} minutes. Please wait a few minutes; this keeps the free AI quota available for everyone.`, 429);
  const body = await req.json().catch(() => null);
  if (!body) return bad("Expected a JSON body.");
  const submission = parseSubmission(body.submission);
  if (typeof submission === "string") return bad(`Invalid form: ${submission}`);
  const resubmissionOf = typeof body.resubmissionOf === "string" && (await getRun(body.resubmissionOf)) ? body.resubmissionOf : undefined;
  const testCaseId = typeof body.testCaseId === "string" ? body.testCaseId : undefined;
  return Response.json(await createRun(submission, { resubmissionOf, testCaseId, visitor }));
}

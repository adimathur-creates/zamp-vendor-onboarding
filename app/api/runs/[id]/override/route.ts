import { getRun, saveRun } from "@/lib/store";
import { bad } from "@/lib/api";
import type { Status } from "@/lib/types";

const STATUSES: Status[] = ["approved", "pending_vendor", "pending_review", "rejected"];

/** A reviewer changes the outcome. A written reason is required; both are kept in the history. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const run = await getRun(id);
  if (!run?.decision) return bad("Run not found or not decided yet.", 404);
  const body = await req.json().catch(() => ({}));
  if (!STATUSES.includes(body.status)) return bad("Pick a valid status.");
  const reason = String(body.reason ?? "").trim();
  if (reason.length < 10) return bad("Write a reason of at least 10 characters. Overrides without a reason can't be audited.");
  run.override = { status: body.status, reason: reason.slice(0, 500), at: new Date().toISOString() };
  await saveRun(run);
  return Response.json(run);
}

import { getRun, listRuns } from "@/lib/store";
import { internalNote, vendorEmail } from "@/lib/messages";
import { bad } from "@/lib/api";


/** One run, its messages, and every other run for the same vendor (the history). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const run = getRun(id);
  if (!run) return bad("Run not found.", 404);
  const history = listRuns().filter((r) => r.vendorKey === run.vendorKey);
  const messages = run.decision ? { email: vendorEmail(run.submission, run.decision), note: internalNote(run.decision) } : null;
  return Response.json({ run, history, messages });
}

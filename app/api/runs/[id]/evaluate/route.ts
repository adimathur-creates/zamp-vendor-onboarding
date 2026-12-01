import { getRun, saveRun } from "@/lib/store";
import { evaluate } from "@/lib/decide";
import { loadReference } from "@/lib/cases";
import { internalNote, vendorEmail } from "@/lib/messages";
import { RULES_VERSION } from "@/lib/config";
import { bad } from "@/lib/api";
import type { ExtractedDoc } from "@/lib/types";


/** Run all 15 rules on the form + what was read, and save the decision. No AI here. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const run = await getRun(id);
  if (!run) return bad("Run not found.", 404);
  if (!run.decision) {
    // If the AI provider failed on any document, don't decide yet: that would blame the vendor for our outage.
    const waiting = Object.values(run.documents).filter((d) => d?.unavailable).map((d) => d!.slot);
    if (waiting.length)
      return Response.json({ error: "The AI reader was unavailable for some documents. Retry reading before deciding.", retry: waiting }, { status: 409 });
    const documents = Object.values(run.documents).filter(Boolean) as ExtractedDoc[];
    run.decision = evaluate({ submission: run.submission, extraction: { documents }, ref: loadReference() });
    run.rulesVersion = RULES_VERSION;
    run.completedAt = new Date().toISOString();
    await saveRun(run);
  }
  return Response.json({ run, messages: { email: vendorEmail(run.submission, run.decision), note: internalNote(run.decision) } });
}

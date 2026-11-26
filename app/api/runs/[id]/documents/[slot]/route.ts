import { getRun, saveRun } from "@/lib/store";
import { readDocument } from "@/lib/reading";
import { MAX_FILE_BYTES, SLOTS, bad } from "@/lib/api";
import type { DocSlot } from "@/lib/types";
export const maxDuration = 60;

/** Read ONE uploaded document with AI and save what was read. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string; slot: string }> }) {
  const { id, slot } = await params;
  if (!SLOTS.includes(slot as DocSlot)) return bad(`Unknown document slot "${slot}".`);
  const run = getRun(id);
  if (!run) return bad("Run not found.", 404);
  if (run.decision) return bad("This run is already decided. Resubmit to start a new run.", 409);

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return bad("Attach a file in the 'file' field.");
  if (file.size > MAX_FILE_BYTES) return bad(`File is ${(file.size / 1e6).toFixed(1)} MB. The limit is 4 MB; please compress or upload a PDF.`, 413);

  const record = await readDocument(slot as DocSlot, Buffer.from(await file.arrayBuffer()), file.type || "application/octet-stream", file.name);
  const fresh = getRun(id)!; // re-read in case another slot finished meanwhile
  fresh.documents[slot as DocSlot] = record;
  saveRun(fresh);
  return Response.json(record);
}

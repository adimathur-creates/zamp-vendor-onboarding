import { getRun, saveDocument } from "@/lib/store";
import { readDocument } from "@/lib/reading";
import { MAX_FILE_BYTES, SLOTS, bad } from "@/lib/api";
import type { DocSlot } from "@/lib/types";
export const maxDuration = 60;

/** Read ONE uploaded document with AI and save what was read. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string; slot: string }> }) {
  const { id, slot } = await params;
  if (!SLOTS.includes(slot as DocSlot)) return bad(`Unknown document slot "${slot}".`);
  const run = await getRun(id);
  if (!run) return bad("Run not found.", 404);
  if (run.decision) return bad("This run is already decided. Resubmit to start a new run.", 409); // a retry before deciding is allowed

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return bad("Attach a file in the 'file' field.");
  if (file.size > MAX_FILE_BYTES) return bad(`File is ${(file.size / 1e6).toFixed(1)} MB. The limit is 4 MB; please compress or upload a PDF.`, 413);

  const record = await readDocument(slot as DocSlot, Buffer.from(await file.arrayBuffer()), file.type || "application/octet-stream", file.name);
  await saveDocument(id, slot as DocSlot, record); // its own row: parallel uploads can't overwrite each other
  return Response.json(record);
}

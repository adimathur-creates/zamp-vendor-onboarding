// Open /api/health after deploying: it says how documents are read and where runs are saved,
// and proves the database answers. Shows no keys or data.
import { listRuns, storageMode } from "@/lib/store";
import { hasApiKey, EXTRACTION_MODEL } from "@/lib/extract";
import { RULES_VERSION } from "@/lib/config";

export async function GET() {
  let storage = "ok";
  try {
    await listRuns(1);
  } catch (e) {
    storage = e instanceof Error ? e.message : "error";
  }
  return Response.json({
    reading: hasApiKey() ? `Claude (${EXTRACTION_MODEL})` : "stored test readings only (no ANTHROPIC_API_KEY)",
    storage: storageMode() === "supabase" ? "Supabase" : "local files (not kept on a hosted link)",
    storageCheck: storage,
    rulesVersion: RULES_VERSION,
  });
}

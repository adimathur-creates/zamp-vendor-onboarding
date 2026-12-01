// Open /api/health after deploying: it says how documents are read and where runs are saved,
// and proves the database answers. Shows no keys or data.
import { listRuns, storageMode } from "@/lib/store";
import { checkGeminiModel, geminiModelPlan, pickReader, probeGeminiModels } from "@/lib/extract";
import { RULES_VERSION } from "@/lib/config";

export async function GET(req: Request) {
  const probe = new URL(req.url).searchParams.get("probe") === "1";
  let storage = "ok";
  try {
    await listRuns(1);
  } catch (e) {
    storage = e instanceof Error ? e.message : "error";
  }
  const reader = pickReader();
  return Response.json({
    reading: reader ? `AI: ${reader.model}` : "stored test readings only (no GEMINI_API_KEY or ANTHROPIC_API_KEY)",
    modelCheck: await checkGeminiModel(),
    modelOrder: await geminiModelPlan(), // the order models are tried in when one is busy
    storage: storageMode() === "supabase" ? "Supabase" : "local files (not kept on a hosted link)",
    storageCheck: storage,
    rulesVersion: RULES_VERSION,
    ...(probe ? { probe: await probeGeminiModels() } : {}),
  });
}

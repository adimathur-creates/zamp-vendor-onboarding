// Decides HOW a document gets read, and says so honestly on screen.
//
//   AI key present           -> the model (Gemini or Claude) reads the file.
//                               If the provider is down for a KNOWN test file, the stored reading is used
//                               and labelled, so a live demo survives an outage. Any other file waits for a retry.
//   No key, known test file  -> use the stored reading for that exact specimen file (matched by its hash),
//                               labelled "stored test reading" in the UI. Lets the demo run without a key.
//   No key, any other file   -> "unavailable": treated as unreadable, the vendor is asked to re-upload.
//                               Never pretends to have read a file it didn't.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { extractDocument, pickReader } from "./extract";
import { loadCases } from "./cases";
import type { DocSlot, ExtractedDoc } from "./types";
import type { DocRecord } from "./store";

export const sha256 = (buf: Buffer) => createHash("sha256").update(buf).digest("hex");

let specimenIndex: Map<string, ExtractedDoc> | undefined;
/** hash of each specimen PDF -> the reading stored for it in that case's extraction.json */
function specimens() {
  if (specimenIndex) return specimenIndex;
  specimenIndex = new Map();
  for (const c of loadCases())
    for (const d of c.extraction.documents) {
      try {
        const buf = readFileSync(join(process.cwd(), "public", "specimens", c.id, `${d.slot}.pdf`));
        specimenIndex.set(`${d.slot}:${sha256(buf)}`, d);
      } catch {
        /* specimen missing: skip */
      }
    }
  return specimenIndex;
}

export async function readDocument(slot: DocSlot, buf: Buffer, mediaType: string, fileName: string): Promise<DocRecord> {
  const start = Date.now();
  const meta = { fileName, fileSize: buf.length, fileHash: sha256(buf) };

  const stored = specimens().get(`${slot}:${meta.fileHash}`);
  const reader = pickReader();
  if (reader) {
    const r = await extractDocument(reader, slot, { base64: buf.toString("base64"), mediaType });
    if (r.unavailable && stored)
      return {
        ...stored, slot, ...meta, source: "stored_test_reading", durationMs: Date.now() - start,
        note: `The AI provider was unavailable (${r.error}). This is a known test file, so its stored reading was used instead.`,
      };
    return { ...r, ...meta, source: "ai", durationMs: Date.now() - start };
  }
  if (stored) return { ...stored, slot, ...meta, source: "stored_test_reading", durationMs: Date.now() - start };
  return {
    slot, detectedType: "unknown", confidence: 0, fields: {}, ...meta, source: "unavailable", durationMs: Date.now() - start,
    error: "AI reading isn't switched on here (no GEMINI_API_KEY or ANTHROPIC_API_KEY), and this isn't one of the stored test files.",
  };
}

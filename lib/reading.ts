// Decides HOW a document gets read, and says so honestly on screen.
//
//   API key present          -> Claude reads the file.
//   No key, known test file  -> use the stored reading for that exact specimen file (matched by its hash),
//                               labelled "stored test reading" in the UI. Lets the demo run without a key.
//   No key, any other file   -> "unavailable": treated as unreadable, the vendor is asked to re-upload.
//                               Never pretends to have read a file it didn't.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { extractDocument, hasApiKey, makeClient } from "./extract";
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

  if (hasApiKey()) {
    const r = await extractDocument(makeClient(), slot, { base64: buf.toString("base64"), mediaType });
    return { ...r, ...meta, source: "claude", durationMs: Date.now() - start };
  }
  const stored = specimens().get(`${slot}:${meta.fileHash}`);
  if (stored) return { ...stored, slot, ...meta, source: "stored_test_reading", durationMs: Date.now() - start };
  return {
    slot, detectedType: "unknown", confidence: 0, fields: {}, ...meta, source: "unavailable", durationMs: Date.now() - start,
    error: "AI reading isn't switched on in this environment (no API key), and this isn't one of the stored test files.",
  };
}

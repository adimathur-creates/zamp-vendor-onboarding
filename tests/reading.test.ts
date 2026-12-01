// The reading layer during an AI outage: known test files survive (labelled), unknown files wait for a retry.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readDocument } from "../lib/reading";

const busy = () => new Response(JSON.stringify({ error: { status: "UNAVAILABLE", message: "high demand" } }), { status: 503 });

describe("reading during an AI outage", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  it("a known test file falls back to its stored reading, and says so", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    vi.stubGlobal("fetch", vi.fn(async () => busy()));
    const buf = readFileSync("public/specimens/01-northwind-happy-path/bank_proof.pdf");
    const d = await readDocument("bank_proof", buf, "application/pdf", "bank_proof.pdf");
    expect(d.source).toBe("stored_test_reading");
    expect(d.confidence).toBeGreaterThan(0.9);
    expect(d.note).toMatch(/unavailable/);
  });

  it("an unknown file is marked unavailable for a retry, never guessed", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    vi.stubGlobal("fetch", vi.fn(async () => busy()));
    const d = await readDocument("bank_proof", Buffer.from("%PDF-1.4 someone else's cheque"), "application/pdf", "mine.pdf");
    expect(d.source).toBe("ai");
    expect(d.unavailable).toBe(true);
    expect(d.confidence).toBe(0);
  });
});

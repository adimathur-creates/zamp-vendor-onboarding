// Tests for the AI reading step, using fake model clients for both Claude and Gemini.
// These prove the failure handling without paying for or waiting on a real model.

import { describe, expect, it } from "vitest";
import { claudeReader, extractDocument, geminiReader, type ModelClient } from "../lib/extract";

const good = {
  detectedType: "cancelled_cheque",
  confidence: 0.94,
  fields: { gstin: "", legalName: "", accountHolder: " NORTHWIND LOGISTICS PVT LTD ", accountNumber: "50200012345678", ifsc: "HDFC0001234", pan: "", name: "" },
};
const pdf = { base64: "JVBERi0=", mediaType: "application/pdf" };
const claudeSays = (obj: unknown): ModelClient => ({ messages: { create: async () => ({ content: [{ type: "text", text: JSON.stringify(obj) }] }) } });

/** A fake fetch that answers like the Gemini REST API, and records what it was sent. */
function fakeGemini(answers: Array<{ status: number; body: unknown }>) {
  const sent: { url: string; body: Record<string, unknown>; headers: Record<string, string> }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    sent.push({ url, body: JSON.parse(String(init.body)), headers: init.headers as Record<string, string> });
    const a = answers.shift() ?? { status: 500, body: {} };
    return new Response(JSON.stringify(a.body), { status: a.status });
  }) as unknown as typeof fetch;
  return { fn, sent };
}
const geminiOk = (obj: unknown) => ({ status: 200, body: { candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] } });

describe("AI document reading (Claude)", () => {
  it("keeps only non-empty, trimmed fields", async () => {
    const d = await extractDocument(claudeReader(claudeSays(good)), "bank_proof", pdf);
    expect(d.detectedType).toBe("cancelled_cheque");
    expect(d.fields).toEqual({ accountHolder: "NORTHWIND LOGISTICS PVT LTD", accountNumber: "50200012345678", ifsc: "HDFC0001234" });
  });

  it("an answer in the wrong format becomes 'unreadable', not a crash", async () => {
    const d = await extractDocument(claudeReader(claudeSays({ decision: "approve" })), "bank_proof", pdf);
    expect(d.confidence).toBe(0);
    expect(d.detectedType).toBe("unknown");
  });

  it("a timeout is retried once, then becomes 'unreadable'", async () => {
    let calls = 0;
    const failing: ModelClient = { messages: { create: async () => { calls++; throw new Error("Request timed out"); } } };
    const d = await extractDocument(claudeReader(failing), "gst_certificate", pdf);
    expect(calls).toBe(2);
    expect(d.error).toMatch(/timed out/);
  });

  it("an unsupported file type is never sent to the model", async () => {
    let called = false;
    const spy: ModelClient = { messages: { create: async () => { called = true; return { content: [] }; } } };
    const d = await extractDocument(claudeReader(spy), "pan_proof", { base64: "x", mediaType: "application/zip" });
    expect(called).toBe(false);
    expect(d.confidence).toBe(0);
  });

  it("extra keys the model invents are dropped", async () => {
    const d = await extractDocument(claudeReader(claudeSays({ ...good, fields: { ...good.fields, approve: "yes" } })), "bank_proof", pdf);
    expect(d.fields).not.toHaveProperty("approve");
  });
});

describe("AI document reading (Gemini)", () => {
  it("sends the document, instructions and schema, and reads the answer", async () => {
    const g = fakeGemini([geminiOk(good)]);
    const d = await extractDocument(geminiReader("test-key", "gemini-test", g.fn), "bank_proof", pdf);
    expect(d.confidence).toBe(0.94);
    expect(d.model).toBe("gemini-test");
    const req = g.sent[0];
    expect(req.url).toContain("/models/gemini-test:generateContent");
    expect(req.headers["x-goog-api-key"]).toBe("test-key");
    expect(JSON.stringify(req.body)).toContain('"mimeType":"application/pdf"');
    expect(req.body.generationConfig).toMatchObject({ responseMimeType: "application/json" });
  });

  it("a quota error (429) is retried once, then becomes 'unreadable' with the reason", async () => {
    const g = fakeGemini([
      { status: 429, body: { error: { status: "RESOURCE_EXHAUSTED", message: "Quota exceeded" } } },
      { status: 429, body: { error: { status: "RESOURCE_EXHAUSTED", message: "Quota exceeded" } } },
    ]);
    const d = await extractDocument(geminiReader("k", "m", g.fn), "pan_proof", pdf);
    expect(g.sent.length).toBe(2);
    expect(d.confidence).toBe(0);
    expect(d.error).toMatch(/RESOURCE_EXHAUSTED/);
  });

  it("recovers when the retry succeeds", async () => {
    const g = fakeGemini([{ status: 503, body: { error: { message: "overloaded" } } }, geminiOk(good)]);
    expect((await extractDocument(geminiReader("k", "m", g.fn), "bank_proof", pdf)).confidence).toBe(0.94);
  });

  it("an empty or non-JSON answer becomes 'unreadable'", async () => {
    const g = fakeGemini([{ status: 200, body: { candidates: [] } }, { status: 200, body: { candidates: [{ content: { parts: [{ text: "Sure! Here it is" }] } }] } }]);
    expect((await extractDocument(geminiReader("k", "m", g.fn), "gst_certificate", pdf)).confidence).toBe(0);
  });

  it("falls back to another model name if the configured one is retired (404)", async () => {
    const g = fakeGemini([{ status: 404, body: { error: { message: "not found" } } }, geminiOk(good)]);
    const r = geminiReader("k", "gemini-old", g.fn);
    const d = await extractDocument(r, "bank_proof", pdf);
    expect(d.confidence).toBe(0.94);
    expect(g.sent[1].url).toContain("/models/gemini-flash-latest:");
    expect(d.model).toBe("gemini-flash-latest");
  });

  it("asks again without the schema if Google rejects the schema (400)", async () => {
    const g = fakeGemini([{ status: 400, body: { error: { message: "Invalid JSON schema: additionalProperties" } } }, geminiOk(good)]);
    const d = await extractDocument(geminiReader("k", "m", g.fn), "bank_proof", pdf);
    expect(d.confidence).toBe(0.94);
    expect(g.sent[0].body.generationConfig).toHaveProperty("responseJsonSchema");
    expect(g.sent[1].body.generationConfig).not.toHaveProperty("responseJsonSchema");
  });
});

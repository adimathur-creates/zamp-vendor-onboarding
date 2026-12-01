// Tests for the AI reading step, using fake model clients for both Claude and Gemini.
// These prove the failure handling without paying for or waiting on a real model.

import { describe, expect, it } from "vitest";
import { beforeEach } from "vitest";
import { claudeReader, extractDocument, geminiReader, orderModels, resetModelDiscovery, type ModelClient } from "../lib/extract";

const good = {
  detectedType: "cancelled_cheque",
  confidence: 0.94,
  fields: { gstin: "", legalName: "", accountHolder: " NORTHWIND LOGISTICS PVT LTD ", accountNumber: "50200012345678", ifsc: "HDFC0001234", pan: "", name: "" },
};
const pdf = { base64: "JVBERi0=", mediaType: "application/pdf" };
const isTranscribe = (system: unknown) => String(system).includes("copy text");
const transcriptReply = { content: [{ type: "text", text: JSON.stringify({ text: "SPECIMEN BANK LTD A/c Holder: NORTHWIND LOGISTICS PVT LTD" }) }] };
const claudeSays = (obj: unknown): ModelClient => ({
  messages: { create: async (p) => (isTranscribe(p.system) ? transcriptReply : { content: [{ type: "text", text: JSON.stringify(obj) }] }) },
});
/** Wraps a fake so the transcription job gets a normal answer and only the extraction job sees the fake's behaviour. */
const onlyExtract = (create: ModelClient["messages"]["create"]): ModelClient => ({
  messages: { create: async (p, o) => (isTranscribe(p.system) ? transcriptReply : create(p, o)) },
});

/** A fake fetch that answers like the Gemini REST API, and records what it was sent. */
function fakeGemini(answers: Array<{ status: number; body: unknown }>) {
  const sent: { url: string; body: Record<string, unknown>; headers: Record<string, string> }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    if (!init.method) return new Response("{}", { status: 404 }); // model-list lookup: pretend discovery is unavailable
    if (String(init.body).includes("Copy all the text"))
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ text: "transcript" }) }] } }] }), { status: 200 });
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

  it("a provider timeout marks the document 'unavailable' (not the vendor's fault)", async () => {
    const failing = onlyExtract(async () => { throw new Error("Request timed out"); });
    const d = await extractDocument(claudeReader(failing), "gst_certificate", pdf);
    expect(d.unavailable).toBe(true);
  });

  it("an API error that isn't an outage is retried once, then 'unreadable'", async () => {
    let calls = 0;
    const failing = onlyExtract(async () => { calls++; throw Object.assign(new Error("bad request"), { status: 400 }); });
    const d = await extractDocument(claudeReader(failing), "gst_certificate", pdf);
    expect(calls).toBe(2);
    expect(d.unavailable).toBeUndefined();
  });

  it("an unsupported file type is never sent to the model", async () => {
    let called = false;
    const spy = onlyExtract(async () => { called = true; return { content: [] }; });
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
  beforeEach(() => resetModelDiscovery());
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

  it("when every model is busy (503, as seen live), the document is 'unavailable', not the vendor's fault", async () => {
    const busy = { status: 503, body: { error: { status: "UNAVAILABLE", message: "This model is currently experiencing high demand." } } };
    const g = fakeGemini([busy, busy, busy]);
    const d = await extractDocument(geminiReader("k", "gemini-3.7-flash", g.fn), "pan_proof", pdf);
    expect(g.sent.map((x) => x.url.split("/models/")[1].split(":")[0])).toEqual(["gemini-3.7-flash", "gemini-flash-lite-latest", "gemini-flash-latest"]);
    expect(d.unavailable).toBe(true);
    expect(d.error).toMatch(/busy or unavailable/);
  });

  it("a busy model (429) hands over to the next model, which answers", async () => {
    const g = fakeGemini([{ status: 429, body: { error: { status: "RESOURCE_EXHAUSTED" } } }, geminiOk(good)]);
    const d = await extractDocument(geminiReader("k", "gemini-3.7-flash", g.fn), "bank_proof", pdf);
    expect(d.confidence).toBe(0.94);
    expect(d.model).toBe("gemini-flash-lite-latest");
  });

  it("a timeout on one model moves on to the next", async () => {
    let n = 0;
    const fn = (async (_url: string, init: RequestInit) => {
      if (!init.method) return new Response("{}", { status: 404 });
      if (String(init.body).includes("Copy all the text"))
        return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ text: "t" }) }] } }] }), { status: 200 });
      if (n++ === 0) { const e = new Error("The operation was aborted due to timeout"); e.name = "TimeoutError"; throw e; }
      return new Response(JSON.stringify(geminiOk(good).body), { status: 200 });
    }) as unknown as typeof fetch;
    const d = await extractDocument(geminiReader("k", "m", fn), "bank_proof", pdf);
    expect(d.confidence).toBe(0.94);
    expect(d.unavailable).toBeUndefined();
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
    expect(g.sent[1].url).toContain("/models/gemini-flash-lite-latest:");
    expect(d.model).toBe("gemini-flash-lite-latest");
  });

  it("asks again without the schema if Google rejects the schema (400)", async () => {
    const g = fakeGemini([{ status: 400, body: { error: { message: "Invalid JSON schema: additionalProperties" } } }, geminiOk(good)]);
    const d = await extractDocument(geminiReader("k", "m", g.fn), "bank_proof", pdf);
    expect(d.confidence).toBe(0.94);
    expect(g.sent[0].body.generationConfig).toHaveProperty("responseJsonSchema");
    expect(g.sent[1].body.generationConfig).not.toHaveProperty("responseJsonSchema");
  });

  it("a refused API key (403) is our configuration problem: 'unavailable', and no other model is tried", async () => {
    const g = fakeGemini([{ status: 403, body: { error: { status: "PERMISSION_DENIED", message: "API key not valid" } } }]);
    const d = await extractDocument(geminiReader("bad", "m", g.fn), "bank_proof", pdf);
    expect(g.sent.length).toBe(1);
    expect(d.unavailable).toBe(true);
    expect(d.error).toMatch(/GEMINI_API_KEY/);
  });

  it("a corrupt file (400) is the document's problem: the vendor is asked for a clearer copy", async () => {
    const g = fakeGemini([
      { status: 400, body: { error: { status: "INVALID_ARGUMENT", message: "Unable to process input image" } } },
      { status: 400, body: { error: { status: "INVALID_ARGUMENT", message: "Unable to process input image" } } },
    ]);
    const d = await extractDocument(geminiReader("k", "m", g.fn), "bank_proof", pdf);
    expect(d.unavailable).toBeUndefined();
    expect(d.confidence).toBe(0);
  });

  it("uses the models Google says are available, Flash first, Flash-Lite as the safety net", () => {
    const available = ["gemini-2.0-flash", "gemini-3.7-flash", "gemini-3.5-flash-lite", "gemini-3.7-flash-image", "text-embedding-004", "gemini-3.1-flash-lite", "gemini-3.7-pro"];
    expect(orderModels("gemini-3.7-flash", available)).toEqual(["gemini-3.7-flash", "gemini-3.5-flash-lite", "gemini-2.0-flash", "gemini-3.1-flash-lite"]);
  });

  it("discovers models from Google and falls through busy ones to a Flash-Lite model", async () => {
    const calls: string[] = [];
    const fn = (async (url: string, init: RequestInit) => {
      if (!init.method) return new Response(JSON.stringify({ models: [
        { name: "models/gemini-3.7-flash", supportedGenerationMethods: ["generateContent"] },
        { name: "models/gemini-3.5-flash-lite", supportedGenerationMethods: ["generateContent"] },
      ] }), { status: 200 });
      if (String(init.body).includes("Copy all the text"))
        return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ text: "t" }) }] } }] }), { status: 200 });
      const m = url.split("/models/")[1].split(":")[0];
      calls.push(m);
      if (m === "gemini-3.7-flash") return new Response(JSON.stringify({ error: { status: "UNAVAILABLE" } }), { status: 503 });
      return new Response(JSON.stringify(geminiOk(good).body), { status: 200 });
    }) as unknown as typeof fetch;
    const d = await extractDocument(geminiReader("k", "gemini-3.7-flash", fn), "bank_proof", pdf);
    expect(calls).toEqual(["gemini-3.7-flash", "gemini-3.5-flash-lite"]);
    expect(d.model).toBe("gemini-3.5-flash-lite");
    expect(d.confidence).toBe(0.94);
  });

  it("attaches the word-for-word transcription for rule C15", async () => {
    const g = fakeGemini([geminiOk(good)]);
    const d = await extractDocument(geminiReader("k", "m", g.fn), "bank_proof", pdf);
    expect(d.rawText).toBe("transcript");
  });
});

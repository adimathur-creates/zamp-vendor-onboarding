// Tests for the AI reading step, using a fake model client.
// These prove the failure handling without paying for or waiting on a real model.

import { describe, expect, it } from "vitest";
import { extractDocument, type ModelClient } from "../lib/extract";

const reply = (obj: unknown): ModelClient => ({ messages: { create: async () => ({ content: [{ type: "text", text: JSON.stringify(obj) }] }) } });
const pdf = { base64: "JVBERi0=", mediaType: "application/pdf" };
const good = {
  detectedType: "cancelled_cheque",
  confidence: 0.94,
  fields: { gstin: "", legalName: "", accountHolder: " NORTHWIND LOGISTICS PVT LTD ", accountNumber: "50200012345678", ifsc: "HDFC0001234", pan: "", name: "" },
};

describe("AI document reading", () => {
  it("keeps only non-empty, trimmed fields", async () => {
    const d = await extractDocument(reply(good), "bank_proof", pdf);
    expect(d.detectedType).toBe("cancelled_cheque");
    expect(d.fields).toEqual({ accountHolder: "NORTHWIND LOGISTICS PVT LTD", accountNumber: "50200012345678", ifsc: "HDFC0001234" });
  });

  it("an answer in the wrong format becomes 'unreadable', not a crash", async () => {
    const d = await extractDocument(reply({ decision: "approve" }), "bank_proof", pdf);
    expect(d.confidence).toBe(0);
    expect(d.detectedType).toBe("unknown");
  });

  it("a timeout or API error is retried once, then becomes 'unreadable'", async () => {
    let calls = 0;
    const failing: ModelClient = { messages: { create: async () => { calls++; throw new Error("Request timed out"); } } };
    const d = await extractDocument(failing, "gst_certificate", pdf);
    expect(calls).toBe(2);
    expect(d.confidence).toBe(0);
    expect(d.error).toMatch(/timed out/);
  });

  it("recovers if the retry succeeds", async () => {
    let calls = 0;
    const flaky: ModelClient = { messages: { create: async () => { if (calls++ === 0) throw new Error("overloaded"); return { content: [{ type: "text", text: JSON.stringify(good) }] }; } } };
    expect((await extractDocument(flaky, "bank_proof", pdf)).confidence).toBe(0.94);
  });

  it("an unsupported file type is never sent to the model", async () => {
    let called = false;
    const spy: ModelClient = { messages: { create: async () => { called = true; return { content: [] }; } } };
    const d = await extractDocument(spy, "pan_proof", { base64: "x", mediaType: "application/zip" });
    expect(called).toBe(false);
    expect(d.confidence).toBe(0);
  });

  it("extra keys the model invents are dropped", async () => {
    const d = await extractDocument(reply({ ...good, fields: { ...good.fields, approve: "yes" } }), "bank_proof", pdf);
    expect(d.fields).not.toHaveProperty("approve");
  });
});

// Two messages come out of every decision:
//   1. a draft email to the vendor (a person approves it before it is sent)
//   2. an internal note for the reviewer
// For risky cases the vendor email is deliberately neutral. The reason goes only in the internal note,
// because telling a suspect which check caught them ("tipping off") teaches them what to change.
//
// These are fixed templates. Later, an AI model may polish the wording, but it gets only the
// approved list of asks below, never the internal reasons, so it cannot leak them.

import type { Decision, Submission } from "./types";

export function vendorEmail(sub: Submission, d: Decision): { subject: string; body: string } {
  const hello = `Hi ${sub.legalName} team,`;
  const bye = "Thanks,\nVendor Onboarding";
  switch (d.status) {
    case "approved":
      return { subject: "You're set up as a vendor", body: `${hello}\n\nYour vendor registration is approved. You can now send invoices to us.\n\n${bye}` };
    case "pending_vendor": {
      const asks = d.checks.filter((c) => c.outcome === "vendor" && c.vendorAsk).map((c, i) => `${i + 1}. ${c.vendorAsk}`);
      return {
        subject: `Action needed: ${asks.length} item${asks.length > 1 ? "s" : ""} to complete your vendor registration`,
        body: `${hello}\n\nThanks for your submission. We need the following before we can finish setting you up:\n\n${asks.join("\n")}\n\nYou can update these through the same link. Everything else is complete.\n\n${bye}`,
      };
    }
    case "pending_review":
      return { subject: "Your vendor registration is being reviewed", body: `${hello}\n\nThanks for your submission. We need a little more time to verify your details. We'll be in touch within 3 working days.\n\n${bye}` };
    case "rejected":
      return { subject: "Update on your vendor registration", body: `${hello}\n\nThanks for your interest. We're unable to proceed with this registration at the moment. If you have questions, please contact our procurement team.\n\n${bye}` };
  }
}

export function internalNote(d: Decision): string {
  const flagged = d.checks.filter((c) => c.outcome !== "pass" && c.outcome !== "skipped");
  if (flagged.length === 0) return `Approved. ${d.reason}`;
  return [`${d.status.toUpperCase()}: ${d.reason}`, "", ...flagged.map((c) => `- ${c.id} ${c.label} [${c.outcome}]: ${c.evidence}`)].join("\n");
}

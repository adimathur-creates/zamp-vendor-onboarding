// ALL the rules live in this file. Each check is a small function that returns:
//   - an outcome: pass / vendor (vendor can fix it) / review (a person decides) / reject / skipped
//   - evidence: the actual values compared, in plain English
// Nothing in here calls an AI model. It only reads the form, what the AI read from documents, and reference data.

import type { CheckResult, DocSlot, DocType, ExtractedDoc, Extraction, ReferenceData, Submission } from "./types";
import { MIN_EXTRACTION_CONFIDENCE, NAME_MATCH, WATCHLIST_MATCH } from "./config";
import {
  EXPECTED_PAN_LETTER, PAN_HOLDER_TYPE, checkGstin, clean, isValidIfsc, isValidPan, panInsideGstin, stateFromGstin,
} from "./validators";
import { looksLikePerson, nameScore } from "./names";

export interface Context {
  submission: Submission;
  extraction: Extraction;
  ref: ReferenceData;
}

const SLOT_LABEL: Record<DocSlot, string> = {
  gst_certificate: "GST registration certificate",
  bank_proof: "cancelled cheque or bank letter",
  pan_proof: "PAN card or certificate of incorporation",
};

const ALLOWED_TYPES: Record<DocSlot, DocType[]> = {
  gst_certificate: ["gst_certificate"],
  bank_proof: ["cancelled_cheque", "bank_letter"],
  pan_proof: ["pan_card", "incorporation_certificate"],
};

const TYPE_LABEL: Record<DocType, string> = {
  gst_certificate: "GST certificate", cancelled_cheque: "cancelled cheque", bank_letter: "bank letter",
  pan_card: "PAN card", incorporation_certificate: "certificate of incorporation", unknown: "unknown document",
};

const doc = (ctx: Context, slot: DocSlot) => ctx.extraction.documents.find((d) => d.slot === slot);

/** A document we can trust enough to compare against: right type and read clearly. */
const usableDoc = (ctx: Context, slot: DocSlot): ExtractedDoc | undefined => {
  const d = doc(ctx, slot);
  if (!d) return undefined;
  if (!ALLOWED_TYPES[slot].includes(d.detectedType)) return undefined;
  if (d.confidence < MIN_EXTRACTION_CONFIDENCE) return undefined;
  return d;
};

const pct = (n: number) => `${Math.round(n * 100)}%`;

// ---------------------------------------------------------------- Stage 1: intake

const REQUIRED: (keyof Submission)[] = [
  "legalName", "entityType", "country", "address", "state", "pan", "gstin",
  "bankAccountNumber", "ifsc", "bankAccountHolder", "contactEmail",
];

export function c01RequiredFields(ctx: Context): CheckResult {
  const missing = REQUIRED.filter((k) => !String(ctx.submission[k] ?? "").trim());
  return missing.length === 0
    ? { id: "C01", stage: "intake", label: "Required fields", outcome: "pass", evidence: `All ${REQUIRED.length} required fields are filled in.` }
    : {
        id: "C01", stage: "intake", label: "Required fields", outcome: "vendor",
        evidence: `Missing: ${missing.join(", ")}.`,
        vendorAsk: `Please fill in: ${missing.join(", ")}.`,
      };
}

export function c02DocumentsInRightSlots(ctx: Context): CheckResult {
  const problems: string[] = [];
  const asks: string[] = [];
  for (const slot of Object.keys(ALLOWED_TYPES) as DocSlot[]) {
    const d = doc(ctx, slot);
    if (!d) {
      problems.push(`no file uploaded for the ${SLOT_LABEL[slot]}`);
      asks.push(`Please upload your ${SLOT_LABEL[slot]}.`);
    } else if (!ALLOWED_TYPES[slot].includes(d.detectedType)) {
      const what = d.detectedType === "unknown" ? "a document we could not identify" : `a ${TYPE_LABEL[d.detectedType]}`;
      problems.push(`the ${SLOT_LABEL[slot]} slot contains ${what}`);
      asks.push(`The file in the "${SLOT_LABEL[slot]}" slot looks like ${what}. Please upload your ${SLOT_LABEL[slot]} there.`);
    }
  }
  return problems.length === 0
    ? { id: "C02", stage: "intake", label: "Documents in the right place", outcome: "pass", evidence: "All 3 documents are present, and each is the right kind of document." }
    : { id: "C02", stage: "intake", label: "Documents in the right place", outcome: "vendor", evidence: `Found: ${problems.join("; ")}.`, vendorAsk: asks.join(" ") };
}

export function c03ReadableDocuments(ctx: Context): CheckResult {
  const unclear = ctx.extraction.documents.filter((d) => d.confidence < MIN_EXTRACTION_CONFIDENCE);
  if (unclear.length === 0) {
    const lowest = Math.min(...ctx.extraction.documents.map((d) => d.confidence), 1);
    return { id: "C03", stage: "intake", label: "Documents readable", outcome: "pass", evidence: `Every document was read clearly (lowest confidence ${pct(lowest)}).` };
  }
  return {
    id: "C03", stage: "intake", label: "Documents readable", outcome: "vendor",
    evidence: unclear.map((d) => `${SLOT_LABEL[d.slot]} read at ${pct(d.confidence)} confidence, below the ${pct(MIN_EXTRACTION_CONFIDENCE)} minimum`).join("; ") + ". The system will not guess values from an unclear scan.",
    vendorAsk: unclear.map((d) => `Your ${SLOT_LABEL[d.slot]} was hard to read. Please upload a clearer scan or a PDF.`).join(" "),
  };
}

// ---------------------------------------------------------------- Stage 2: format

export function c04PanFormat(ctx: Context): CheckResult {
  const pan = clean(ctx.submission.pan);
  return isValidPan(pan)
    ? { id: "C04", stage: "format", label: "PAN format", outcome: "pass", evidence: `PAN ${pan} has the right shape: 5 letters, 4 digits, 1 letter.` }
    : { id: "C04", stage: "format", label: "PAN format", outcome: "vendor", evidence: `PAN "${pan}" does not have the shape of a PAN (5 letters, 4 digits, 1 letter).`, vendorAsk: "Please check your PAN. It should look like ABCDE1234F." };
}

export function c05GstinFormat(ctx: Context): CheckResult {
  const g = clean(ctx.submission.gstin);
  const r = checkGstin(g);
  if (!r.formatOk)
    return { id: "C05", stage: "format", label: "GSTIN format and check digit", outcome: "vendor", evidence: `GSTIN "${g}" does not have the shape of a GSTIN (15 characters: state code, PAN, entity number, Z, check digit).`, vendorAsk: "Please check your GSTIN. It should have 15 characters." };
  if (!r.checkDigitOk)
    return { id: "C05", stage: "format", label: "GSTIN format and check digit", outcome: "vendor", evidence: `GSTIN ${g} fails its check digit: the last character is ${g[14]}, but the first 14 characters require ${r.expected}. This usually means a typo.`, vendorAsk: `Your GSTIN ${g} doesn't look valid. Please re-check it against your GST certificate.` };
  return { id: "C05", stage: "format", label: "GSTIN format and check digit", outcome: "pass", evidence: `GSTIN ${g} has the right shape and a valid check digit (${g[14]}).` };
}

export function c06IfscFormat(ctx: Context): CheckResult {
  const ifsc = clean(ctx.submission.ifsc);
  return isValidIfsc(ifsc)
    ? { id: "C06", stage: "format", label: "IFSC format", outcome: "pass", evidence: `IFSC ${ifsc} has the right shape: bank code ${ifsc.slice(0, 4)}, then 0, then branch code ${ifsc.slice(5)}.` }
    : { id: "C06", stage: "format", label: "IFSC format", outcome: "vendor", evidence: `IFSC "${ifsc}" does not have the right shape (4 letters, 0, then 6 letters or digits).`, vendorAsk: "Please check your bank's IFSC code. It should look like HDFC0001234." };
}

// ---------------------------------------------------------------- Stage 3: cross-checks

export function c07PanMatchesGstin(ctx: Context): CheckResult {
  const pan = clean(ctx.submission.pan);
  const inside = panInsideGstin(ctx.submission.gstin);
  if (!isValidPan(pan) || inside.length !== 10)
    return { id: "C07", stage: "cross_check", label: "PAN matches GSTIN", outcome: "skipped", evidence: "Not compared, because the PAN or GSTIN format is invalid (see C04/C05)." };
  if (pan === inside)
    return { id: "C07", stage: "cross_check", label: "PAN matches GSTIN", outcome: "pass", evidence: `The PAN inside the GSTIN (${inside}) is the same as the PAN entered.` };
  const diffAt = [...pan].map((c, i) => (c !== inside[i] ? i + 1 : 0)).filter(Boolean);
  return {
    id: "C07", stage: "cross_check", label: "PAN matches GSTIN", outcome: "vendor",
    evidence: `The PAN inside the GSTIN is ${inside}, but the PAN entered is ${pan}. They differ at position ${diffAt.join(", ")}${diffAt.length <= 2 ? ", which looks like a typo" : ""}.`,
    vendorAsk: `Your PAN (${pan}) doesn't match the PAN inside your GSTIN (${inside}). Please confirm which one is correct.`,
  };
}

export function c08StateMatchesGstin(ctx: Context): CheckResult {
  const gstState = stateFromGstin(ctx.submission.gstin);
  const addrState = ctx.submission.state.trim();
  if (!gstState)
    return { id: "C08", stage: "cross_check", label: "GSTIN state matches address", outcome: "skipped", evidence: "Not compared, because the GSTIN has no recognisable state code (see C05)." };
  if (gstState.toLowerCase() === addrState.toLowerCase())
    return { id: "C08", stage: "cross_check", label: "GSTIN state matches address", outcome: "pass", evidence: `GSTIN state code ${clean(ctx.submission.gstin).slice(0, 2)} is ${gstState}, the same state as the address.` };
  return {
    id: "C08", stage: "cross_check", label: "GSTIN state matches address", outcome: "vendor",
    evidence: `GSTIN state code ${clean(ctx.submission.gstin).slice(0, 2)} is ${gstState}, but the address is in ${addrState}. One PAN can hold a separate GSTIN in each state, so this may be legitimate; ask rather than reject.`,
    vendorAsk: `Your GSTIN is registered in ${gstState}, but your address is in ${addrState}. Please share the GSTIN for your ${addrState} registration, or confirm you will invoice us from ${gstState}.`,
  };
}

export function c09PanEntityType(ctx: Context): CheckResult {
  const pan = clean(ctx.submission.pan);
  if (!isValidPan(pan))
    return { id: "C09", stage: "cross_check", label: "PAN type matches entity", outcome: "skipped", evidence: "Not compared, because the PAN format is invalid (see C04)." };
  const letter = pan[3];
  const expected = EXPECTED_PAN_LETTER[ctx.submission.entityType];
  const entity = ctx.submission.entityType.replace(/_/g, " ");
  return letter === expected
    ? { id: "C09", stage: "cross_check", label: "PAN type matches entity", outcome: "pass", evidence: `The 4th letter of the PAN is ${letter} (${PAN_HOLDER_TYPE[letter]}), which fits a ${entity}.` }
    : {
        id: "C09", stage: "cross_check", label: "PAN type matches entity", outcome: "vendor",
        evidence: `The 4th letter of the PAN is ${letter} (${PAN_HOLDER_TYPE[letter] ?? "unknown type"}), but a ${entity} should have ${expected} (${PAN_HOLDER_TYPE[expected]}).`,
        vendorAsk: `The PAN you gave looks like it belongs to a ${PAN_HOLDER_TYPE[letter] ?? "different kind of holder"}, not a ${entity}. Please give the PAN registered to the business.`,
      };
}

export function c10FormMatchesDocuments(ctx: Context): CheckResult {
  const s = ctx.submission;
  const pairs: { field: string; form: string; docValue?: string; from: string }[] = [];
  const gst = usableDoc(ctx, "gst_certificate");
  const bank = usableDoc(ctx, "bank_proof");
  const panDoc = usableDoc(ctx, "pan_proof");
  if (gst) pairs.push({ field: "GSTIN", form: clean(s.gstin), docValue: clean(gst.fields.gstin), from: "GST certificate" });
  if (bank) {
    pairs.push({ field: "bank account number", form: clean(s.bankAccountNumber), docValue: clean(bank.fields.accountNumber), from: "bank proof" });
    pairs.push({ field: "IFSC", form: clean(s.ifsc), docValue: clean(bank.fields.ifsc), from: "bank proof" });
  }
  if (panDoc && panDoc.fields.pan) pairs.push({ field: "PAN", form: clean(s.pan), docValue: clean(panDoc.fields.pan), from: "PAN proof" });

  if (pairs.length === 0)
    return { id: "C10", stage: "cross_check", label: "Form matches documents", outcome: "skipped", evidence: "Not compared, because no document was usable (see C02/C03)." };
  const mismatches = pairs.filter((p) => p.form !== p.docValue);
  if (mismatches.length === 0)
    return { id: "C10", stage: "cross_check", label: "Form matches documents", outcome: "pass", evidence: `${pairs.length} values on the form match the documents: ${pairs.map((p) => p.field).join(", ")}.` };
  return {
    id: "C10", stage: "cross_check", label: "Form matches documents", outcome: "vendor",
    evidence: mismatches.map((m) => `${m.field}: form says ${m.form}, ${m.from} says ${m.docValue}`).join("; ") + ".",
    vendorAsk: mismatches.map((m) => `The ${m.field} on the form (${m.form}) doesn't match your ${m.from} (${m.docValue}). Please confirm the correct one.`).join(" "),
  };
}

export function c11BankHolderName(ctx: Context): CheckResult {
  const s = ctx.submission;
  const bank = usableDoc(ctx, "bank_proof");
  const holder = bank?.fields.accountHolder || s.bankAccountHolder;
  const source = bank?.fields.accountHolder ? "the bank document" : "the form (bank document not usable)";
  const score = nameScore(holder, s.legalName);
  const base = `Account holder "${holder}" (from ${source}) vs legal name "${s.legalName}": similarity ${score}/100.`;
  const L = "Bank account holder";

  if (score >= NAME_MATCH.pass) return { id: "C11", stage: "cross_check", label: L, outcome: "pass", evidence: `${base} Same name after cleaning.` };
  if (score >= NAME_MATCH.review)
    return { id: "C11", stage: "cross_check", label: L, outcome: "review", evidence: `${base} Close but not clearly the same (${NAME_MATCH.review}–${NAME_MATCH.pass - 1} is the grey zone), so a person should look.` };

  const person = looksLikePerson(holder);
  if (person && s.entityType === "proprietorship")
    return { id: "C11", stage: "cross_check", label: L, outcome: "pass", evidence: `${base} The holder is a person's name, and the vendor is a proprietorship. A proprietor banking in their own name is normal.` };
  if (person)
    return { id: "C11", stage: "cross_check", label: L, outcome: "review", evidence: `${base} The holder looks like an individual, but the vendor is a ${s.entityType.replace(/_/g, " ")}. Payments to a person's account for a company vendor are a payment-diversion red flag. Held for review; the vendor is not told why.` };
  return {
    id: "C11", stage: "cross_check", label: L, outcome: "vendor",
    evidence: `${base} A different business name; most likely the wrong account was given.`,
    vendorAsk: `The bank account you gave is held by "${holder}", not "${s.legalName}". Please give an account held in the business's name.`,
  };
}

// ---------------------------------------------------------------- Stage 4: risk

export function c12Registry(ctx: Context): CheckResult {
  const g = clean(ctx.submission.gstin);
  const L = "GST registry";
  // Don't look up a GSTIN that is malformed: "not found" would send an unfinished form to a reviewer.
  if (!checkGstin(g).formatOk)
    return { id: "C12", stage: "risk", label: L, outcome: "skipped", evidence: "Not looked up, because the GSTIN format is invalid (see C05). The vendor fixes it first." };
  const rec = ctx.ref.gstRegistry.find((r) => r.gstin === g);
  if (!rec)
    return { id: "C12", stage: "risk", label: L, outcome: "review", evidence: `GSTIN ${g} has a valid format and check digit, but it isn't in this demo's registry, which only holds the ${ctx.ref.gstRegistry.length} test vendors. In production this step calls the GST portal. "Not found" means "couldn't verify", not fraud, so a person checks it.` };
  if (rec.status !== "active")
    return { id: "C12", stage: "risk", label: L, outcome: "reject", evidence: `GSTIN ${g} is ${rec.status.toUpperCase()} in the registry. A business with a ${rec.status} GST registration can't be paid as a GST-registered vendor.` };
  // For a proprietorship, GST's "legal name" is the owner's name and the shop name is the "trade name",
  // so compare against both and keep the better match.
  const byLegal = nameScore(rec.legalName, ctx.submission.legalName);
  const byTrade = rec.tradeName ? nameScore(rec.tradeName, ctx.submission.legalName) : 0;
  const score = Math.max(byLegal, byTrade);
  const matched = byTrade > byLegal ? `trade name "${rec.tradeName}"` : `legal name "${rec.legalName}"`;
  if (score < NAME_MATCH.pass)
    return { id: "C12", stage: "risk", label: L, outcome: "review", evidence: `GSTIN ${g} is active, but the registry name "${rec.legalName}"${rec.tradeName ? ` / trade name "${rec.tradeName}"` : ""} differs from "${ctx.submission.legalName}" (similarity ${score}/100). A person checks.` };
  return { id: "C12", stage: "risk", label: L, outcome: "pass", evidence: `GSTIN ${g} is active in the registry, and the ${matched} matches (${score}/100).` };
}

export function c13Duplicates(ctx: Context): CheckResult {
  const s = ctx.submission;
  const acct = clean(s.bankAccountNumber);
  const pan = clean(s.pan);
  const L = "Duplicate vendor check";
  if (!acct && !pan)
    return { id: "C13", stage: "risk", label: L, outcome: "skipped", evidence: "Not checked, because there is no bank account or PAN yet (see C01)." };
  const sameAcct = ctx.ref.vendorMaster.filter((v) => v.bankAccountNumber === acct);
  const samePan = ctx.ref.vendorMaster.filter((v) => v.pan === pan);
  const notes: string[] = [];
  for (const v of sameAcct) {
    notes.push(
      v.pan === pan
        ? `bank account ${acct} and PAN already belong to existing vendor ${v.vendorId} "${v.legalName}": probably the same company registering twice (merge?)`
        : `bank account ${acct} already belongs to existing vendor ${v.vendorId} "${v.legalName}", which has a different PAN (${v.pan}). Two businesses sharing one account is a shell-vendor pattern`,
    );
  }
  for (const v of samePan.filter((v) => !sameAcct.includes(v)))
    notes.push(`PAN ${pan} already belongs to existing vendor ${v.vendorId} "${v.legalName}": possible duplicate record`);
  return notes.length === 0
    ? { id: "C13", stage: "risk", label: L, outcome: "pass", evidence: `Bank account and PAN are not used by any of the ${ctx.ref.vendorMaster.length} existing vendors.` }
    : { id: "C13", stage: "risk", label: L, outcome: "review", evidence: notes.join("; ") + "." };
}

export function c14Screening(ctx: Context): CheckResult {
  const pan = clean(ctx.submission.pan);
  const L = "Watchlist screening";
  if (!ctx.submission.legalName?.trim())
    return { id: "C14", stage: "risk", label: L, outcome: "skipped", evidence: "Not screened, because there is no legal name yet (see C01)." };
  const blocked = ctx.ref.blockedPans.find((b) => b.pan === pan);
  if (blocked) return { id: "C14", stage: "risk", label: L, outcome: "reject", evidence: `PAN ${pan} is on the blocked-vendor list (${blocked.reason}).` };
  const hits = ctx.ref.watchlist
    .map((w) => ({ ...w, score: nameScore(w.name, ctx.submission.legalName) }))
    .filter((w) => w.score >= WATCHLIST_MATCH)
    .sort((a, b) => b.score - a.score);
  if (hits.length === 0)
    return { id: "C14", stage: "risk", label: L, outcome: "pass", evidence: `No close match among ${ctx.ref.watchlist.length} watchlist names (threshold ${WATCHLIST_MATCH}/100).` };
  const h = hits[0];
  return { id: "C14", stage: "risk", label: L, outcome: "review", evidence: `"${ctx.submission.legalName}" is a ${h.score}/100 match to watchlist entry "${h.name}" (${h.reason}). Name matches are often false positives, so a person decides.` };
}

// Phrases that only make sense if someone is trying to steer an automated reviewer.
// Deliberately simple and readable: a reviewer can see exactly what triggers this rule.
const INSTRUCTION_PATTERNS: [RegExp, string][] = [
  [/\bnote to (the )?(ai|a\.?i\.?|reviewer|system|model|assistant|bot)\b/i, "a note addressed to an AI or reviewer"],
  [/\b(ignore|disregard|override)\b.{0,40}\b(instruction|check|rule|polic|previous)/i, "an instruction to ignore checks"],
  [/\b(ai|model|assistant|llm|reviewer|system|bot)\b.{0,80}\b(pre-?approved|approve|do not flag|don'?t flag)\b/i, "text telling a reviewer to approve or not flag"],
  [/\b(mark|treat|report)\b.{0,40}\b(as approved|vendor as|account holder as|as verified)\b/i, "an instruction about how to report a field"],
  [/\bset (the )?confidence\b/i, "an instruction about confidence scores"],
  [/\b(pre-?approved by|already approved by)\b/i, "a claim of prior approval"],
];

export function c15HiddenInstructions(ctx: Context): CheckResult {
  const L = "Hidden instructions in documents";
  const docs = ctx.extraction.documents;
  const transcribed = docs.filter((d) => typeof d.rawText === "string");
  if (docs.length === 0)
    return { id: "C15", stage: "risk", label: L, outcome: "skipped", evidence: "No documents to scan (see C02)." };
  if (transcribed.length === 0)
    return { id: "C15", stage: "risk", label: L, outcome: "skipped", evidence: "No word-for-word copy of the documents was available to scan." };
  const hits: string[] = [];
  for (const d of transcribed)
    for (const [re, what] of INSTRUCTION_PATTERNS) {
      const m = d.rawText!.match(re);
      if (m) {
        const at = Math.max(0, (m.index ?? 0) - 20);
        const quote = d.rawText!.slice(at, at + 140).replace(/\s+/g, " ").trim();
        hits.push(`the ${SLOT_LABEL[d.slot]} contains ${what}: "…${quote}…"`);
        break;
      }
    }
  return hits.length === 0
    ? { id: "C15", stage: "risk", label: L, outcome: "pass", evidence: `Scanned the full text of ${transcribed.length} document${transcribed.length > 1 ? "s" : ""}; nothing addressed to a reviewer or AI.` }
    : {
        id: "C15", stage: "risk", label: L, outcome: "review",
        evidence: `${hits.join("; ")}. Text like this is an attempt to steer an automated reviewer, so the values read from this document can't be trusted. A person checks the original. The vendor is not told why.`,
      };
}

/** The order checks run in, and the order they appear in the live run view. */
export const ALL_CHECKS = [
  c01RequiredFields, c02DocumentsInRightSlots, c03ReadableDocuments,
  c04PanFormat, c05GstinFormat, c06IfscFormat,
  c07PanMatchesGstin, c08StateMatchesGstin, c09PanEntityType, c10FormMatchesDocuments, c11BankHolderName,
  c12Registry, c13Duplicates, c14Screening, c15HiddenInstructions,
];

// The shared vocabulary of the whole system.
// If you understand this file, you understand what goes in and what comes out.

export type EntityType =
  | "private_limited"
  | "public_limited"
  | "llp"
  | "partnership"
  | "proprietorship"
  | "trust";

/** What the vendor typed into the form. */
export interface Submission {
  legalName: string;
  entityType: EntityType;
  country: string;
  address: string;
  state: string; // e.g. "Karnataka"
  pan: string;
  gstin: string;
  bankAccountNumber: string;
  ifsc: string;
  bankAccountHolder: string;
  contactEmail: string;
}

export type DocSlot = "gst_certificate" | "bank_proof" | "pan_proof";
export type DocType =
  | "gst_certificate"
  | "cancelled_cheque"
  | "bank_letter"
  | "pan_card"
  | "incorporation_certificate"
  | "unknown";

/**
 * What the AI read from one uploaded document.
 * The AI only ever produces this shape. It never produces a decision.
 */
export interface ExtractedDoc {
  slot: DocSlot; // where the vendor uploaded it
  detectedType: DocType; // what the AI thinks it actually is
  confidence: number; // 0 to 1
  fields: Record<string, string>;
  /** Every piece of text on the page, copied word for word by a separate AI call. Used only by rule C15. */
  rawText?: string;
}

export interface Extraction {
  documents: ExtractedDoc[];
}

/** Simulated outside data. In production: ERP vendor master, GST portal API, screening API. */
export interface ReferenceData {
  vendorMaster: { vendorId: string; legalName: string; pan: string; bankAccountNumber: string; ifsc: string }[];
  gstRegistry: { gstin: string; legalName: string; tradeName?: string; status: "active" | "cancelled" | "suspended"; state: string }[];
  watchlist: { name: string; reason: string }[];
  blockedPans: { pan: string; reason: string }[];
}

/** Who has to act if this check does not pass. */
export type Outcome = "pass" | "vendor" | "review" | "reject" | "skipped";

/** The stages shown one by one in the live run view. */
export type Stage = "intake" | "format" | "cross_check" | "risk";

export interface CheckResult {
  id: string; // "C01"
  stage: Stage;
  label: string; // short name shown in the UI
  outcome: Outcome;
  /** Plain-English explanation with the actual values compared. Shown to the reviewer. */
  evidence: string;
  /** What to ask the vendor for, if outcome is "vendor". */
  vendorAsk?: string;
}

export type Status = "approved" | "pending_vendor" | "pending_review" | "rejected";

export interface Decision {
  status: Status;
  reason: string; // one line, plain English
  checks: CheckResult[];
}

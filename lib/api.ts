// Small helpers shared by the API routes.
import { z } from "zod";
import type { Submission } from "./types";

export const SLOTS = ["gst_certificate", "bank_proof", "pan_proof"] as const;
export const MAX_FILE_BYTES = 4 * 1024 * 1024; // under the ~4.5 MB request cap on hosting platforms

const str = z.string().max(300).default("");
export const SubmissionSchema = z.object({
  legalName: str, country: str, address: str, state: str, pan: str, gstin: str,
  bankAccountNumber: str, ifsc: str, bankAccountHolder: str, contactEmail: str,
  entityType: z.enum(["private_limited", "public_limited", "llp", "partnership", "proprietorship", "trust"]),
});

export const parseSubmission = (x: unknown): Submission | string => {
  const r = SubmissionSchema.safeParse(x);
  return r.success ? (r.data as Submission) : r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
};

export const bad = (message: string, status = 400) => Response.json({ error: message }, { status });

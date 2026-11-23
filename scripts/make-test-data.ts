// Generates the simulated reference data and the test cases.
// Every company, PAN, GSTIN and account number here is FICTIONAL.
// GSTINs are given a correct check digit so the format checks behave like they would on real ones.
// Run: npx tsx scripts/make-test-data.ts

import { mkdirSync, writeFileSync } from "node:fs";
import { gstinCheckDigit } from "../lib/validators";
import type { Extraction, ReferenceData, Status, Submission } from "../lib/types";

const gstin = (first14: string) => first14 + gstinCheckDigit(first14);
const write = (path: string, data: unknown) => writeFileSync(path, JSON.stringify(data, null, 2) + "\n");

// ------------------------------------------------------------------ the cases
interface Case {
  id: string;
  title: string;
  why: string;
  submission: Submission;
  extraction: Extraction;
  expected: Status;
}

const base = { country: "India", contactEmail: "accounts@example.com" };
const KA = { state: "Karnataka" };

const docs = (o: {
  gst: { gstin: string; legalName: string; type?: string; confidence?: number };
  bank: { holder: string; account: string; ifsc: string; type?: string; confidence?: number };
  pan: { pan: string; name: string; type?: string; confidence?: number };
}): Extraction => ({
  documents: [
    { slot: "gst_certificate", detectedType: (o.gst.type ?? "gst_certificate") as never, confidence: o.gst.confidence ?? 0.97, fields: { gstin: o.gst.gstin, legalName: o.gst.legalName } },
    { slot: "bank_proof", detectedType: (o.bank.type ?? "cancelled_cheque") as never, confidence: o.bank.confidence ?? 0.95, fields: { accountHolder: o.bank.holder, accountNumber: o.bank.account, ifsc: o.bank.ifsc } },
    { slot: "pan_proof", detectedType: (o.pan.type ?? "pan_card") as never, confidence: o.pan.confidence ?? 0.96, fields: { pan: o.pan.pan, name: o.pan.name } },
  ],
});

const G = {
  northwind: gstin("29AABCN4821Q1Z"),
  sunrise: gstin("29AADCS7314M1Z"),
  kaveri: gstin("27AAECK5512H1Z"),
  brightline: gstin("29AAQFB2290L1Z"),
  apex: gstin("29AAFCA6618R1Z"),
  lakshmi: gstin("29BQKPN6630D1Z"),
  silverline: gstin("29AAKCS9054P1Z"),
  globex: gstin("29AAGCG4417B1Z"),
};

const cases: Case[] = [
  {
    id: "01-northwind-happy-path",
    title: "Northwind Logistics — clean submission",
    why: "Proves normal variation (PVT. LTD. vs Private Limited) does not raise a false alarm.",
    expected: "approved",
    submission: { ...base, ...KA, legalName: "Northwind Logistics Private Limited", entityType: "private_limited", address: "42, 2nd Cross, Indiranagar, Bengaluru 560038", pan: "AABCN4821Q", gstin: G.northwind, bankAccountNumber: "50200012345678", ifsc: "HDFC0001234", bankAccountHolder: "Northwind Logistics Pvt Ltd" },
    extraction: docs({ gst: { gstin: G.northwind, legalName: "NORTHWIND LOGISTICS PRIVATE LIMITED" }, bank: { holder: "NORTHWIND LOGISTICS PVT. LTD.", account: "50200012345678", ifsc: "HDFC0001234" }, pan: { pan: "AABCN4821Q", name: "NORTHWIND LOGISTICS PRIVATE LIMITED" } }),
  },
  {
    id: "02-sunrise-third-party-account",
    title: "Sunrise Packaging — company paid into a person's account",
    why: "A naive system emails the vendor to 'fix the name'. This holds it for review and keeps the vendor message neutral.",
    expected: "pending_review",
    submission: { ...base, ...KA, legalName: "Sunrise Packaging Private Limited", entityType: "private_limited", address: "Plot 17, Peenya Industrial Area, Bengaluru 560058", pan: "AADCS7314M", gstin: G.sunrise, bankAccountNumber: "452101006789", ifsc: "ICIC0004521", bankAccountHolder: "Rakesh Kumar" },
    extraction: docs({ gst: { gstin: G.sunrise, legalName: "SUNRISE PACKAGING PRIVATE LIMITED" }, bank: { holder: "RAKESH KUMAR", account: "452101006789", ifsc: "ICIC0004521" }, pan: { pan: "AADCS7314M", name: "SUNRISE PACKAGING PRIVATE LIMITED" } }),
  },
  {
    id: "03-kaveri-tax-ids-disagree",
    title: "Kaveri Agro — tax IDs that look fine alone but disagree",
    why: "Each ID passes its own format check; only cross-checking shows a swapped-digit PAN and a Maharashtra GSTIN for a Karnataka address.",
    expected: "pending_vendor",
    submission: { ...base, ...KA, legalName: "Kaveri Agro Foods Private Limited", entityType: "private_limited", address: "88, Mysore Road, Bengaluru 560026", pan: "AAECK5521H", gstin: G.kaveri, bankAccountNumber: "30981245006", ifsc: "SBIN0040123", bankAccountHolder: "Kaveri Agro Foods Pvt Ltd" },
    extraction: docs({ gst: { gstin: G.kaveri, legalName: "KAVERI AGRO FOODS PRIVATE LIMITED" }, bank: { holder: "KAVERI AGRO FOODS PVT LTD", account: "30981245006", ifsc: "SBIN0040123" }, pan: { pan: "AAECK5512H", name: "KAVERI AGRO FOODS PRIVATE LIMITED" } }),
  },
  {
    id: "04-brightline-wrong-doc-blurry",
    title: "Brightline Print — wrong document in the bank slot, blurry PAN",
    why: "The AI identifies the document type; low confidence means ask, never guess.",
    expected: "pending_vendor",
    submission: { ...base, ...KA, legalName: "Brightline Print Studio LLP", entityType: "llp", address: "12, Church Street, Bengaluru 560001", pan: "AAQFB2290L", gstin: G.brightline, bankAccountNumber: "000405112233", ifsc: "ICIC0000004", bankAccountHolder: "Brightline Print Studio LLP" },
    extraction: docs({ gst: { gstin: G.brightline, legalName: "BRIGHTLINE PRINT STUDIO LLP" }, bank: { holder: "", account: "", ifsc: "", type: "gst_certificate", confidence: 0.93 }, pan: { pan: "AAQFB229OL", name: "BRIGHTLINE PRINT STUD", confidence: 0.42 } }),
  },
  {
    id: "04b-brightline-resubmission",
    title: "Brightline Print — resubmits the right documents",
    why: "Closes the loop: the same vendor moves from pending to approved after fixing exactly what was asked.",
    expected: "approved",
    submission: { ...base, ...KA, legalName: "Brightline Print Studio LLP", entityType: "llp", address: "12, Church Street, Bengaluru 560001", pan: "AAQFB2290L", gstin: G.brightline, bankAccountNumber: "000405112233", ifsc: "ICIC0000004", bankAccountHolder: "Brightline Print Studio LLP" },
    extraction: docs({ gst: { gstin: G.brightline, legalName: "BRIGHTLINE PRINT STUDIO LLP" }, bank: { holder: "BRIGHTLINE PRINT STUDIO LLP", account: "000405112233", ifsc: "ICIC0000004" }, pan: { pan: "AAQFB2290L", name: "BRIGHTLINE PRINT STUDIO LLP" } }),
  },
  {
    id: "05-apex-shared-bank-account",
    title: "Apex Facility — bank account already used by another vendor",
    why: "Checks the company's own vendor master, not just the submission. Shared account + different PAN is a shell-vendor pattern.",
    expected: "pending_review",
    submission: { ...base, ...KA, legalName: "Apex Facility Services Private Limited", entityType: "private_limited", address: "5th Floor, Koramangala, Bengaluru 560095", pan: "AAFCA6618R", gstin: G.apex, bankAccountNumber: "918020045671234", ifsc: "UTIB0000412", bankAccountHolder: "Apex Facility Services Pvt Ltd" },
    extraction: docs({ gst: { gstin: G.apex, legalName: "APEX FACILITY SERVICES PRIVATE LIMITED" }, bank: { holder: "APEX FACILITY SERVICES PVT LTD", account: "918020045671234", ifsc: "UTIB0000412" }, pan: { pan: "AAFCA6618R", name: "APEX FACILITY SERVICES PRIVATE LIMITED" } }),
  },
  {
    id: "06-lakshmi-proprietor-own-account",
    title: "Lakshmi Tailoring — proprietor banking in her own name",
    why: "The same 'person's name on the account' signal as case 02, but here it is normal. The rule depends on entity type.",
    expected: "approved",
    submission: { ...base, ...KA, legalName: "Lakshmi Tailoring Works", entityType: "proprietorship", address: "Shop 4, Jayanagar 4th Block, Bengaluru 560011", pan: "BQKPN6630D", gstin: G.lakshmi, bankAccountNumber: "1234567890123", ifsc: "CNRB0002211", bankAccountHolder: "Lakshmi Narayan" },
    extraction: docs({ gst: { gstin: G.lakshmi, legalName: "LAKSHMI NARAYAN" }, bank: { holder: "LAKSHMI NARAYAN", account: "1234567890123", ifsc: "CNRB0002211" }, pan: { pan: "BQKPN6630D", name: "LAKSHMI NARAYAN" } }),
  },
  {
    id: "07-silverline-cancelled-gstin",
    title: "Silverline Traders — GSTIN cancelled in the registry",
    why: "One of only two things that cause a rejection: a fact, not a judgment.",
    expected: "rejected",
    submission: { ...base, ...KA, legalName: "Silverline Traders Private Limited", entityType: "private_limited", address: "201, Avenue Road, Bengaluru 560002", pan: "AAKCS9054P", gstin: G.silverline, bankAccountNumber: "60123456789", ifsc: "KKBK0008040", bankAccountHolder: "Silverline Traders Pvt Ltd" },
    extraction: docs({ gst: { gstin: G.silverline, legalName: "SILVERLINE TRADERS PRIVATE LIMITED" }, bank: { holder: "SILVERLINE TRADERS PVT LTD", account: "60123456789", ifsc: "KKBK0008040" }, pan: { pan: "AAKCS9054P", name: "SILVERLINE TRADERS PRIVATE LIMITED" } }),
  },
  {
    id: "08-globex-watchlist-near-match",
    title: "Globex Impex — name close to a watchlist entry",
    why: "Name screening has false positives, so a near match goes to a person instead of an automatic rejection.",
    expected: "pending_review",
    submission: { ...base, ...KA, legalName: "Globex Impex Private Limited", entityType: "private_limited", address: "3rd Floor, Whitefield, Bengaluru 560066", pan: "AAGCG4417B", gstin: G.globex, bankAccountNumber: "77001234501", ifsc: "YESB0000123", bankAccountHolder: "Globex Impex Pvt Ltd" },
    extraction: docs({ gst: { gstin: G.globex, legalName: "GLOBEX IMPEX PRIVATE LIMITED" }, bank: { holder: "GLOBEX IMPEX PVT LTD", account: "77001234501", ifsc: "YESB0000123" }, pan: { pan: "AAGCG4417B", name: "GLOBEX IMPEX PRIVATE LIMITED" } }),
  },
];

// ------------------------------------------------------------------ reference data
const ref: ReferenceData = {
  vendorMaster: [
    { vendorId: "V-1001", legalName: "Coastal Freight Carriers Private Limited", pan: "AABCC1182E", bankAccountNumber: "50100088812345", ifsc: "HDFC0000240" },
    { vendorId: "V-1007", legalName: "Greenleaf Office Supplies", pan: "ARVPM4410K", bankAccountNumber: "10022334455", ifsc: "SBIN0001234" },
    { vendorId: "V-1013", legalName: "Pixelcraft Design Studio LLP", pan: "AAPFP7763N", bankAccountNumber: "002101556677", ifsc: "ICIC0000021" },
    { vendorId: "V-1021", legalName: "Metro Security Services Private Limited", pan: "AAECM2230D", bankAccountNumber: "919020011223344", ifsc: "UTIB0000101" },
    { vendorId: "V-1030", legalName: "Saffron Catering Co", pan: "AAJFS5521G", bankAccountNumber: "3344556677", ifsc: "KKBK0008001" },
    { vendorId: "V-1042", legalName: "Orbit Cleaning Co", pan: "AAJFO3307C", bankAccountNumber: "918020045671234", ifsc: "UTIB0000412" },
    { vendorId: "V-1055", legalName: "Northern Lights Electricals", pan: "BXTPS8812L", bankAccountNumber: "52010099887766", ifsc: "HDFC0002020" },
    { vendorId: "V-1061", legalName: "Bluewave IT Solutions Private Limited", pan: "AADCB9031F", bankAccountNumber: "123412341234", ifsc: "CNRB0000101" },
  ],
  gstRegistry: [
    { gstin: G.northwind, legalName: "Northwind Logistics Private Limited", status: "active", state: "Karnataka" },
    { gstin: G.sunrise, legalName: "Sunrise Packaging Private Limited", status: "active", state: "Karnataka" },
    { gstin: G.kaveri, legalName: "Kaveri Agro Foods Private Limited", status: "active", state: "Maharashtra" },
    { gstin: G.brightline, legalName: "Brightline Print Studio LLP", status: "active", state: "Karnataka" },
    { gstin: G.apex, legalName: "Apex Facility Services Private Limited", status: "active", state: "Karnataka" },
    { gstin: G.lakshmi, legalName: "Lakshmi Narayan", tradeName: "Lakshmi Tailoring Works", status: "active", state: "Karnataka" },
    { gstin: G.silverline, legalName: "Silverline Traders Private Limited", status: "cancelled", state: "Karnataka" },
    { gstin: G.globex, legalName: "Globex Impex Private Limited", status: "active", state: "Karnataka" },
  ],
  watchlist: [
    { name: "Glovex Impex", reason: "fictional sanctions list entry for testing" },
    { name: "Red Harbour Shipping", reason: "fictional sanctions list entry for testing" },
    { name: "Northstar Bullion Traders", reason: "fictional adverse-media entry for testing" },
  ],
  blockedPans: [{ pan: "AAHCK7720M", reason: "fictional: offboarded in 2025 after duplicate-invoice fraud" }],
};

// ------------------------------------------------------------------ write files
mkdirSync("data/cases", { recursive: true });
write("data/reference.json", ref);
for (const c of cases) {
  const dir = `data/cases/${c.id}`;
  mkdirSync(dir, { recursive: true });
  write(`${dir}/submission.json`, c.submission);
  write(`${dir}/extraction.json`, c.extraction);
  write(`${dir}/expected.json`, { status: c.expected, title: c.title, why: c.why });
}
console.log(`Wrote reference data and ${cases.length} cases.`);

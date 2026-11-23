// Format checks for Indian business identifiers.
// These need no outside data, so they work on ANY input a reviewer types in.

import type { EntityType } from "./types";

/** PAN: 5 letters, 4 digits, 1 letter. Example: AABCN4821Q */
export const PAN_PATTERN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

/** GSTIN: 2-digit state code + 10-character PAN + entity number + "Z" + check digit. */
export const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** IFSC: 4-letter bank code, then a zero, then a 6-character branch code. Example: HDFC0001234 */
export const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/;

export const clean = (s: string | undefined) => (s ?? "").trim().toUpperCase().replace(/\s+/g, "");

export const isValidPan = (pan: string) => PAN_PATTERN.test(clean(pan));
export const isValidIfsc = (ifsc: string) => IFSC_PATTERN.test(clean(ifsc));

const GST_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/**
 * The 15th character of a GSTIN is a check digit calculated from the first 14.
 * How: give each character a value 0–35, multiply alternately by 1 and 2,
 * add up (quotient + remainder) of each product divided by 36,
 * and the check digit is whatever brings the total up to a multiple of 36.
 * A single typo almost always breaks it, which is why a failure means "ask the vendor", not "fraud".
 */
export function gstinCheckDigit(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const value = GST_CHARS.indexOf(first14[i]);
    const product = value * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return GST_CHARS[(36 - (sum % 36)) % 36];
}

export function checkGstin(gstin: string): { formatOk: boolean; checkDigitOk: boolean; expected?: string } {
  const g = clean(gstin);
  if (!GSTIN_PATTERN.test(g)) return { formatOk: false, checkDigitOk: false };
  const expected = gstinCheckDigit(g.slice(0, 14));
  return { formatOk: true, checkDigitOk: g[14] === expected, expected };
}

/** Characters 3–12 of a GSTIN are the business's PAN. */
export const panInsideGstin = (gstin: string) => clean(gstin).slice(2, 12);

/** First two digits of a GSTIN are the state code. */
export const GST_STATE_CODES: Record<string, string> = {
  "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh",
  "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh",
  "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur",
  "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal",
  "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat",
  "26": "Dadra and Nagar Haveli and Daman and Diu", "27": "Maharashtra", "29": "Karnataka",
  "30": "Goa", "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry",
  "35": "Andaman and Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh",
};

export const stateFromGstin = (gstin: string) => GST_STATE_CODES[clean(gstin).slice(0, 2)];

/**
 * The 4th letter of a PAN says what kind of holder it is.
 * C = company, F = firm or LLP, P = individual (a proprietorship uses the owner's PAN), T = trust.
 */
export const PAN_HOLDER_TYPE: Record<string, string> = {
  C: "company", F: "firm or LLP", P: "individual", T: "trust", H: "Hindu undivided family",
  A: "association of persons", B: "body of individuals", G: "government", J: "artificial juridical person", L: "local authority",
};

export const EXPECTED_PAN_LETTER: Record<EntityType, string> = {
  private_limited: "C",
  public_limited: "C",
  llp: "F",
  partnership: "F",
  proprietorship: "P",
  trust: "T",
};

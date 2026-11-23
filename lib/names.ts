// Name matching. Deterministic: same two names always give the same score.

/** Words that make "PVT. LTD." and "Private Limited" look the same after cleaning. */
const EXPAND: Record<string, string> = {
  PVT: "PRIVATE", PRIV: "PRIVATE", LTD: "LIMITED", CO: "COMPANY",
  CORP: "CORPORATION", INTL: "INTERNATIONAL", TECH: "TECHNOLOGIES", SVCS: "SERVICES",
  "&": "AND",
};

/** Legal-form words. Removed before comparing, because entity type is checked separately (C09). */
const LEGAL_FORM = new Set(["PRIVATE", "LIMITED", "LLP", "COMPANY", "CORPORATION", "INC", "THE", "M/S", "MS"]);

/** Words that only businesses use. If a name has none, it probably belongs to a person. */
const BUSINESS_WORDS = new Set([
  ...LEGAL_FORM, "ENTERPRISES", "INDUSTRIES", "SERVICES", "SOLUTIONS", "TECHNOLOGIES", "TECHNOLOGY",
  "TRADERS", "TRADING", "LOGISTICS", "PACKAGING", "FOODS", "AGRO", "WORKS", "STUDIO", "PRINT",
  "EXPORTS", "IMPORTS", "IMPEX", "VENTURES", "GROUP", "HOLDINGS", "ASSOCIATES", "CONSULTANTS",
  "SYSTEMS", "INTERNATIONAL", "GLOBAL", "CLEANING", "FACILITY", "FACILITIES", "TRUST", "FOUNDATION",
  "STORE", "STORES", "MART", "AGENCY", "AGENCIES", "TAILORING", "CONSTRUCTIONS", "PHARMA", "MOTORS",
]);

/** Upper-case, drop punctuation and "M/S", expand abbreviations. Returns the list of words. */
export function normaliseName(name: string): string[] {
  return (name ?? "")
    .toUpperCase()
    .replace(/M\/S\.?/g, " ")
    .replace(/&/g, " AND ")
    .replace(/[^A-Z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => EXPAND[w] ?? w);
}

/** Edit distance: how many single-letter changes turn a into b. */
function levenshtein(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = temp;
    }
  }
  return prev[b.length];
}

/**
 * 0–100 similarity of two business names.
 * Clean both, drop legal-form words, sort the words (so word order doesn't matter),
 * then measure how few letter changes separate them.
 */
export function nameScore(a: string, b: string): number {
  const core = (n: string) => normaliseName(n).filter((w) => !LEGAL_FORM.has(w)).sort().join(" ");
  const x = core(a);
  const y = core(b);
  if (!x && !y) return 100;
  const longest = Math.max(x.length, y.length);
  return Math.round((1 - levenshtein(x, y) / longest) * 100);
}

/** True if a name has no business words, and 1–4 plain words: it is probably a person's name. */
export function looksLikePerson(name: string): boolean {
  const words = normaliseName(name);
  if (words.length === 0 || words.length > 4) return false;
  return words.every((w) => /^[A-Z]+$/.test(w) && !BUSINESS_WORDS.has(w));
}

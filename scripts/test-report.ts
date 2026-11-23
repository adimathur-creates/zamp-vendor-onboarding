// Prints the test report: every case, what we expected, what the rules decided, and why.
// Run: npm run report    (add --detail to see every flagged check's evidence)

import { loadCases, loadReference } from "../lib/cases";
import { evaluate } from "../lib/decide";
import { RULES_VERSION } from "../lib/config";

const detail = process.argv.includes("--detail");
const ref = loadReference();
let passed = 0;
const cases = loadCases();

console.log(`\nTest report (rules v${RULES_VERSION})\n`);
for (const c of cases) {
  const d = evaluate({ submission: c.submission, extraction: c.extraction, ref });
  const ok = d.status === c.expected;
  if (ok) passed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${c.id.padEnd(36)} expected ${c.expected.padEnd(15)} got ${d.status}`);
  console.log(`      ${d.reason}`);
  if (detail)
    for (const ch of d.checks.filter((x) => x.outcome !== "pass"))
      console.log(`        ${ch.id} [${ch.outcome}] ${ch.evidence}`);
}
console.log(`\n${passed}/${cases.length} cases match their expected result.\n`);
process.exit(passed === cases.length ? 0 : 1);

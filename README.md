# Vendor Onboarding — AI reads, rules decide

A working vendor onboarding process for a mid-size Indian company. A vendor submits a form and three documents.
AI reads the documents. Fourteen written rules decide: **approved**, **pending (vendor fixes)**, **pending (a person reviews)** or **rejected**,
with the evidence behind every decision.

Built for Zamp's AI Solutions case study (PS-2).

## Run it

```bash
npm install
npm test            # unit tests + every test case + hostile-input tests
npm run report      # test report: each case, expected vs actual, and why
npm run report -- --detail   # the same, with every flagged check's evidence
```

## Where things are

| File | What it is |
| --- | --- |
| `CLAUDE.md` | The spec. Inputs, the 14 checks, the decision table, the test cases |
| `DECISIONS.md` | Every design choice and the reason for it |
| `lib/checks.ts` | **All the rules, in one file** |
| `lib/decide.ts` | The decision table: most severe outcome wins |
| `lib/validators.ts` | PAN, GSTIN (with its real check digit), IFSC, state codes |
| `lib/names.ts` | Name cleaning and matching ("PVT. LTD." = "Private Limited") |
| `lib/messages.ts` | Vendor email drafts and internal reviewer notes |
| `data/reference.json` | Simulated vendor master, GST registry and watchlist (all fictional) |
| `data/cases/` | 9 test cases: form, what the AI read, expected result, specimen documents |

## Status

- [x] Rules engine, decision table, 9 test cases, hostile-input tests (20/20 passing)
- [ ] AI document reading (Claude API, JSON schema, confidence scores)
- [ ] Web app: submit, live run view, decision card, dashboard
- [ ] Deployed link

All companies, PANs, GSTINs and account numbers in this repo are fictional. Specimen documents are stamped "SPECIMEN - TEST DATA".

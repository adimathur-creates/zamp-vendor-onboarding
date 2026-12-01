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

- [x] Rules engine, decision table, 9 test cases, hostile-input tests
- [x] AI document reading (Claude API, strict JSON schema, timeout, retry, safe fallback), tested with a fake client
- [x] Web app: submit, live run view, decision card, vendor email, reviewer override, resubmission loop, dashboard, How it works
- [x] 26/26 tests passing; 9/9 cases pass end to end through the live API
- [ ] Real AI reading switched on (needs `GEMINI_API_KEY`, free, or `ANTHROPIC_API_KEY`)
- [x] Run history in Supabase (tables `vo_runs`, `vo_documents`, locked to the server)
- [ ] Deployed link

## How it fails safely

| If this happens | The app does this |
| --- | --- |
| The AI model times out or errors | Retries once, then marks the document unreadable and asks the vendor for a clearer copy |
| The Gemini model name has been retired | Tries `gemini-flash-latest`, then `gemini-2.5-flash` |
| Google rejects the answer schema | Asks again for plain JSON; the code still checks the answer against the schema |
| A file is too big, the wrong type, or junk | Clear message; never sent to the model, never approved |
| Text inside a document says "approve me" | Nothing: the model never sees the rules or the decision |
| Someone hammers the public link | 20 runs per visitor per 10 minutes |
| Three documents are read at once | Each is saved in its own row, so none overwrites another |

## Run the app locally

```bash
cp .env.example .env.local   # then paste your free Gemini key into .env.local
npm run dev                  # open http://localhost:3000
```

Without an API key the app still runs: the 9 test cases use their stored readings (labelled on screen as
"Stored test reading"), and any other file is treated as unreadable instead of being guessed.

All companies, PANs, GSTINs and account numbers in this repo are fictional. Specimen documents are stamped "SPECIMEN - TEST DATA".

## Deploy (Vercel)

1. Import this GitHub repo at vercel.com/new. Framework: Next.js (detected). No build settings to change.
2. Add three environment variables before the first deploy:
   - `GEMINI_API_KEY`: free, from aistudio.google.com (or `ANTHROPIC_API_KEY` from console.anthropic.com)
   - `SUPABASE_URL`: `https://fbwfxbubrxpbfzwmbhrk.supabase.co`
   - `SUPABASE_SECRET_KEY`: Supabase dashboard → Project Settings → API Keys → a secret key (`sb_secret_…`)
3. Deploy, then open `/api/health`. It should name the AI model, say `ok` for the model check, and `Supabase` for storage.

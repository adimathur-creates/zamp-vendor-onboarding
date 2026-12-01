# Decisions log

One line per decision: what I chose, and why. This becomes the demo narration and the interview answers.

| # | Decision | Why |
| --- | --- | --- |
| 1 | AI reads documents and drafts emails; rules make every decision | Same input gives the same answer, every decision traces to a rule, and a document can't talk the system into approving itself |
| 2 | Four statuses, not three: pending is split into "vendor" and "review" | "Pending" hides who has to act. Splitting it tells the ops team who owns the next step |
| 3 | A bad GSTIN check digit goes back to the vendor, not to rejection | One typo breaks the check digit. Rejecting typos would reject honest vendors |
| 4 | Only two things cause a rejection: a cancelled GSTIN, or a PAN on the blocked list | Those are facts, not judgments. Everything that needs judgment goes to a person |
| 5 | Watchlist name matches go to review, not rejection | Name screening has many false positives; auto-rejecting them would block real vendors |
| 6 | The bank-name rule depends on entity type | A proprietor banking in their own name is normal. A private limited company paid into a person's account is a payment-diversion red flag |
| 7 | GSTIN not found in the registry → review, not reject | The registry here is simulated. "Not found" means "couldn't verify", which is a reason to check, not proof of fraud |
| 8 | Unreadable document → ask the vendor for a clearer copy | Guessing a value from a blurry scan is how wrong bank details get approved |
| 9 | Risky cases get a neutral message to the vendor; the reason stays internal | Telling a suspect which check caught them ("tipping off") teaches them what to change |
| 10 | Rules are tested against fixed "what the AI read" files, separately from the AI itself | I can prove the rules are right without paying for or waiting on a model. The AI step gets its own tests |
| 11 | Thresholds (90 / 75 for names, 0.75 for confidence) live in one config file | They're assumptions. A real customer would tune them on their past data, weighing a good vendor delayed against a bad vendor approved |
| 12 | Risk checks (registry, duplicates, watchlist) run only once the basic data is valid | A test caught an empty form landing in the review queue because a blank GSTIN came back "not found". Reviewers' time is the scarcest resource; incomplete forms go back to the vendor first |
| 13 | The registry check compares against both the GST legal name and the trade name | For a proprietorship, GST's legal name is the owner's name and the shop name is the trade name. Comparing only legal names would flag every honest proprietor |
| 14 | The model never sees the form, the rules or the decision; it only reads one document at a time | It can't be talked into approving anything because it has no power to. Anything a document "says" ends up, at most, as a field value the rules then check |
| 15 | Any AI failure (timeout, bad format, unsupported file) becomes an "unreadable" document, retried once first | The vendor is asked for a clearer copy instead of the process crashing or guessing. Tested with a fake client |
| 16 | Dropped "temperature 0" from the spec | The current Claude API has no temperature setting. Repeatability comes from a fixed model and a strict output schema checked in code |
| 17 | Each document is sent in its own request, not all three together | Hosting platforms cap a request at about 4.5 MB. One file per request keeps phone photos from failing, and lets each step light up live as it finishes |
| 18 | Without an API key, only the known test files get a stored reading, matched by file hash, and the screen says so | The demo works offline, but it never pretends to have read a file it didn't. Any other file is treated as unreadable |
| 19 | The 4 rule stages are revealed one by one on screen, about 0.3 s apart | The rules run in milliseconds. Revealing them in order lets a non-technical person follow what happened. The AI reading steps are shown in real time |
| 20 | A reviewer can change any outcome, but only with a written reason, and both are kept | Humans must be able to overrule the system, and every overrule needs to be auditable. Overrides are also the main signal for tuning the rules |
| 21 | Turned off the framework's new page caching | Every run changes the data, so pages must always read fresh history. Caching would show stale dashboards |
| 22 | Fixed: "Vendor resubmits" from a result screen showed the old result | Found by clicking through the full loop in a browser. The form now always starts fresh for a resubmission |
| 23 | Each document is saved as its own database row, not inside the run record | Found while moving to Supabase: the 3 documents are read at the same time, and saving each into the whole run let one overwrite another. Tested with 5 rounds of parallel uploads, all 3 documents kept every time |
| 24 | The Supabase tables are locked: row level security on, no access rules, no grants to public roles | Only the app's server, using a secret key kept in hosting settings, can read or write. Nobody can query vendor data from a browser |
| 25 | Added /api/health | After deploying, one link confirms how documents are read and that the database answers, without showing keys or data |
| 26 | Document reading uses Gemini's free tier, with Claude kept as a drop-in alternative | Same instructions, same schema and the same checks for both, picked by which key is set. Free tier for the demo; the trade-off is that Google may use free-tier inputs to improve its products, which is fine for fictional test data but not for a real customer's documents |
| 27 | /api/health asks Google whether the configured model exists | Model names change often. One link tells you if the name is wrong, and GEMINI_MODEL fixes it without touching the code |
| 28 | Gemini falls back to other model names on a 404, and drops the schema on a schema 400 | Two failures that would make every document "unreadable" on the hosted link, and that can't be tested from the build workspace. The fallbacks recover automatically; the answer is still checked against the schema in code either way |
| 29 | Each visitor can start 20 runs per 10 minutes | The link is public and the AI quota is free and limited. Without a cap, one person could use it up before a reviewer opens the link. The IP is hashed, never stored raw |
| 30 | An AI outage never becomes the vendor's problem | Found on the live link: Google answered "503 high demand" and the app asked the vendor to re-upload. Now: busy or slow models hand over to backup models; if all fail, or the key is refused, the run is held with a "Retry reading" button and nothing is decided. Only a corrupt file (400) goes back to the vendor |
| 31 | During an outage, the 9 known test files use their stored readings, labelled on screen | A reviewer's live demo shouldn't depend on Google's capacity that minute. It only applies to the known specimen files, matched by hash; any other file waits for a retry |
| 32 | The app asks Google which models the key can use, instead of hard-coding names | On the live link, gemini-3.7-flash was overloaded, gemini-2.5-flash had been retired, and gemini-flash-latest pointed back to the busy model. Now it tries the configured model, then other Flash models, then Flash-Lite (less accurate, far less busy), at most 4 per document. /api/health shows the order |

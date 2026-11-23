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

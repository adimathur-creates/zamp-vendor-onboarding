// The decision table. Small on purpose: you should be able to read it aloud in the interview.
//
//   any check = reject   -> rejected
//   any check = review   -> pending_review   (a person decides)
//   any check = vendor   -> pending_vendor   (the vendor can fix it)
//   otherwise            -> approved
//
// Most severe wins. "skipped" checks are ignored: they were not run because an earlier check failed.

import { ALL_CHECKS, type Context } from "./checks";
import type { CheckResult, Decision, Status } from "./types";

export function decide(checks: CheckResult[]): Decision {
  const by = (o: CheckResult["outcome"]) => checks.filter((c) => c.outcome === o);
  const list = (cs: CheckResult[]) => cs.map((c) => `${c.id} ${c.label}`).join(", ");

  let status: Status;
  let reason: string;
  if (by("reject").length) {
    status = "rejected";
    reason = `Definite fail: ${list(by("reject"))}.`;
  } else if (by("review").length) {
    status = "pending_review";
    reason = `Needs a person to decide: ${list(by("review"))}.`;
  } else if (by("vendor").length) {
    status = "pending_vendor";
    reason = `Vendor needs to fix ${by("vendor").length} item${by("vendor").length > 1 ? "s" : ""}: ${list(by("vendor"))}.`;
  } else {
    status = "approved";
    reason = `All ${checks.filter((c) => c.outcome === "pass").length} checks passed.`;
  }
  return { status, reason, checks };
}

/** Run every check in order, then decide. */
export function evaluate(ctx: Context): Decision {
  return decide(ALL_CHECKS.map((check) => check(ctx)));
}

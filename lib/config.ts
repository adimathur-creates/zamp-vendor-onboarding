// Every tunable number in one place.
// These are assumptions, not facts. A real customer would tune them on their own past onboarding data.

export const RULES_VERSION = "1.1.0";

export const NAME_MATCH = {
  pass: 90, // score at or above this: names are the same
  review: 75, // between this and `pass`: a person should look
};

export const MIN_EXTRACTION_CONFIDENCE = 0.75;

/** A legal name scoring at or above this against a watchlist entry goes to a person. */
export const WATCHLIST_MATCH = 85;

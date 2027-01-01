/** Who is asked before analytics load, and what that means for one visit. Pure, tested by `npm test`. */

// The EU with its outlying regions, the rest of the EEA, the UK and Switzerland need a yes first. So does China, and
// Quebec wants profiling off until asked: a country code cannot tell provinces apart, so all of Canada is asked.
const ASK_FIRST = new Set(
  ("AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE " +
    "AX GF GP MF MQ RE YT IS LI NO GB GI GG IM JE CH CA CN").split(" "),
);

/** The two-letter country in Cloudflare's `/cdn-cgi/trace`, or null when the answer is not one. */
export function countryFromTrace(trace: string): string | null {
  return /^loc=([A-Z0-9]{2})$/m.exec(trace)?.[1] ?? null;
}

/** A country that cannot be told (`XX`, Tor's `T1`, nothing at all) is asked. */
export function needsConsent(country: string | null): boolean {
  return !country || country === "XX" || country === "T1" || ASK_FIRST.has(country);
}

export type AnalyticsChoice = "on" | "off" | "ask" | "wait";

/** What the visitor chose comes first, then their browser's signal, then where they are (`null`: not known yet). */
export function analyticsChoice(visit: {
  saved: "granted" | "denied" | null;
  globalPrivacyControl: boolean;
  consentNeeded: boolean | null;
}): AnalyticsChoice {
  if (visit.saved) return visit.saved === "granted" ? "on" : "off";
  if (visit.globalPrivacyControl) return "off";
  if (visit.consentNeeded === null) return "wait";
  return visit.consentNeeded ? "ask" : "on";
}

// Who is asked before analytics load. Run: npm test
import assert from "node:assert/strict";
import test from "node:test";
import { analyticsChoice, countryFromTrace, needsConsent } from "./consent-region.ts";

test("visitors in the EU, EEA, UK, Switzerland, Canada and China are asked first", () => {
  for (const country of ["DE", "FR", "ES", "IE", "NO", "IS", "GB", "CH", "CA", "CN", "RE"]) {
    assert.equal(needsConsent(country), true, country);
  }
});

test("visitors elsewhere are not", () => {
  for (const country of ["US", "MX", "BR", "IN", "AU", "JP"]) assert.equal(needsConsent(country), false, country);
});

test("a country that cannot be told is asked", () => {
  for (const country of [null, "", "XX", "T1"]) assert.equal(needsConsent(country), true, String(country));
});

test("the country is read from Cloudflare's trace, and nothing else is taken", () => {
  assert.equal(countryFromTrace("fl=1\nip=203.0.113.4\nloc=MX\ntls=TLSv1.3\n"), "MX");
  assert.equal(countryFromTrace("<!doctype html><title>Not found</title>"), null);
});

const state = { saved: null, globalPrivacyControl: false, consentNeeded: false };

test("analytics are on without asking only where that is allowed", () => {
  assert.equal(analyticsChoice(state), "on");
  assert.equal(analyticsChoice({ ...state, consentNeeded: true }), "ask");
  assert.equal(analyticsChoice({ ...state, consentNeeded: null }), "wait");
});

test("a choice the visitor made wins over where they are", () => {
  assert.equal(analyticsChoice({ ...state, saved: "denied" }), "off");
  assert.equal(analyticsChoice({ ...state, saved: "granted", consentNeeded: true }), "on");
});

test("Global Privacy Control is a decline everywhere", () => {
  assert.equal(analyticsChoice({ ...state, globalPrivacyControl: true }), "off");
});

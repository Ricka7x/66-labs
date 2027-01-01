"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Clarity from "@microsoft/clarity";
import { analyticsChoice, countryFromTrace, needsConsent } from "../lib/consent-region";

const GA_MEASUREMENT_ID = "G-53S1NP5SF6";
const CLARITY_PROJECT_ID = "yrnkerysvr";
const STORAGE_KEY = "66labs-consent";
const OPEN_EVENT = "66labs:open-cookie-settings";
const CHANGE_EVENT = "66labs:consent-changed";

type Choice = "granted" | "denied";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    globalPrivacyControl?: boolean;
  }
  interface Navigator {
    globalPrivacyControl?: boolean;
  }
}

function readChoice(): Choice | null {
  try {
    const v = window.localStorage.getItem(STORAGE_KEY);
    return v === "granted" || v === "denied" ? v : null;
  } catch {
    return null;
  }
}

/** Held in memory too, so a choice still applies for this visit if storage is blocked. */
let memoryChoice: Choice | null = null;

function writeChoice(choice: Choice) {
  memoryChoice = choice;
  try {
    window.localStorage.setItem(STORAGE_KEY, choice);
  } catch {
    /* storage blocked */
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** The visitor's own choice on this site, if they made one. */
function savedChoice(): Choice | null {
  return readChoice() ?? memoryChoice;
}

/** Whether this visitor's country has to be asked. Cloudflare answers on our own domain; no answer means ask. */
async function lookUpConsentNeeded(): Promise<boolean> {
  try {
    const response = await fetch("/cdn-cgi/trace", { cache: "no-store" });
    return needsConsent(response.ok ? countryFromTrace(await response.text()) : null);
  } catch {
    return true;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Removes the Google Analytics and Clarity cookies this site may have set. */
function clearTrackingCookies() {
  const host = window.location.hostname;
  const root = host.split(".").slice(-2).join(".");
  const domains = [undefined, host, `.${host}`, `.${root}`];
  document.cookie.split(";").forEach((raw) => {
    const name = raw.split("=")[0].trim();
    if (!/^(_ga|_gid|_gat|_clck|_clsk|CLID|ANONCHK|MUID|SM|SRM_B)/.test(name)) return;
    domains.forEach((d) => {
      document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${d ? `; domain=${d}` : ""}`;
    });
  });
}

function loadGoogleAnalytics() {
  if (window.gtag) return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() {
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  };
  window.gtag("js", new Date());
  window.gtag("config", GA_MEASUREMENT_ID);
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
  document.head.appendChild(script);
}

function startClarity() {
  Clarity.init(CLARITY_PROJECT_ID);
  Clarity.consentV2({ ad_Storage: "denied", analytics_Storage: "granted" });
}

/**
 * Loads Google Analytics and Microsoft Clarity. Where the law wants a yes first (`consent-region.ts`) nothing from
 * either is requested until the visitor accepts; elsewhere they load at once, with the footer to turn them off. A
 * Global Privacy Control signal counts as a decline everywhere. The choice is kept in localStorage.
 */
export function AnalyticsConsent() {
  const pathname = usePathname();
  // "pending" on the server and during hydration: no banner, nothing loaded.
  const saved = useSyncExternalStore<Choice | null | "pending">(subscribe, savedChoice, () => "pending");
  const [consentNeeded, setConsentNeeded] = useState<boolean | null>(null);
  const [reopened, setReopened] = useState(false);
  const choice =
    saved === "pending"
      ? "wait"
      : analyticsChoice({ saved, globalPrivacyControl: !!navigator.globalPrivacyControl, consentNeeded });
  const open = reopened || choice === "ask";

  // Only looked up for a visitor whose own choice does not already decide it.
  const undecided = saved === null;
  useEffect(() => {
    if (!undecided || navigator.globalPrivacyControl) return;
    let current = true;
    void lookUpConsentNeeded().then((needed) => current && setConsentNeeded(needed));
    return () => {
      current = false;
    };
  }, [undecided]);

  useEffect(() => {
    const reopen = () => setReopened(true);
    window.addEventListener(OPEN_EVENT, reopen);
    return () => window.removeEventListener(OPEN_EVENT, reopen);
  }, []);

  useEffect(() => {
    if (choice !== "on") return;
    loadGoogleAnalytics();
    startClarity();
  }, [choice]);

  useEffect(() => {
    if (choice !== "on") return;
    Clarity.setTag("page", pathname);
  }, [choice, pathname]);

  const decide = useCallback(
    (next: Choice) => {
      const wasOn = choice === "on";
      writeChoice(next);
      setReopened(false);
      if (next === "denied" && wasOn) {
        clearTrackingCookies();
        // Scripts already running can't be unloaded, so start clean.
        window.location.reload();
      }
    },
    [choice],
  );

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label="Cookies"
      className="fixed inset-x-0 bottom-0 z-[90] border-t border-white/10 bg-ink px-4 py-2.5 text-paper shadow-2xl"
    >
      <div className="mx-auto flex max-w-5xl flex-col items-center justify-center gap-2 sm:flex-row sm:gap-5">
        <p className="text-center font-sans text-xs leading-snug text-[rgba(243,245,249,0.75)] sm:text-left">
          Google Analytics and Microsoft Clarity (which records anonymised sessions) set cookies to show how this site
          is used. <Link href="/cookies" className="underline">Cookies</Link> and{" "}
          <Link href="/privacy" className="underline">privacy</Link>.
        </p>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={() => decide("denied")}
            className="rounded-full border border-paper px-4 py-1.5 font-mono text-xs uppercase tracking-[0.08em] hover:bg-paper hover:text-ink"
          >
            Decline
          </button>
          <button
            type="button"
            onClick={() => decide("granted")}
            className="rounded-full border border-paper px-4 py-1.5 font-mono text-xs uppercase tracking-[0.08em] hover:bg-paper hover:text-ink"
          >
            Accept
          </button>
        </div>
      </div>
    </div>
  );
}

/** Footer control that reopens the banner so a choice can be changed. */
export function CookieSettingsButton({ className }: { className?: string }) {
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}>
      Cookie settings
    </button>
  );
}

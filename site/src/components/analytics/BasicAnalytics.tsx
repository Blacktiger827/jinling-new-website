"use client";

import { useEffect } from "react";
import { safeReferrer } from "../inquiry/events";
import { cleanPath,readConsent } from "../inquiry/sources";

const MEASUREMENT_ID = "G-RRNGWGVYEY";

declare global {
  interface Window {
    dataLayer?: IArguments[];
    gtag?: (...args: unknown[]) => void;
    jinlingAnalyticsInitialized?: boolean;
  }
}

export function BasicAnalytics() {
  useEffect(() => {
    // Preview builds and local development must not enter production reports.
    if (
      window.location.hostname !== "www.jinlingmetals.com" ||
      window.jinlingAnalyticsInitialized || readConsent()!=="all" || location.pathname==="/inquiry-preview"
    ) {
      return;
    }

    window.jinlingAnalyticsInitialized = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function () {
      // Google tag's standard queue stores each call as an arguments object.
      // eslint-disable-next-line prefer-rest-params
      window.dataLayer!.push(arguments);
    };
    window.gtag("js", new Date());
    const path=cleanPath(location.pathname)||"/";
    const q=new URL(location.href).searchParams, safe=new URL(location.origin+path);
    if(q.get("googsrc")==="ai-uk")safe.searchParams.set("googsrc","ai-uk");
    const source=q.get("utm_source")?.toLowerCase()||"", medium=q.get("utm_medium")?.toLowerCase()||"";
    if(/^(chatgpt|google|bing|gemini|deepseek|grok|perplexity|claude|copilot|linkedin|newsletter|facebook)(\.(com|ai))?$/.test(source))safe.searchParams.set("utm_source",source);
    if(/^(ai-assistant|referral|organic|social|email|cpc|ppc|paid|paidsearch|display)$/.test(medium))safe.searchParams.set("utm_medium",medium);
    window.gtag("config", MEASUREMENT_ID, {
      page_location: safe.href,
      page_referrer: safeReferrer(),
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
    });

    const script = document.createElement("script");
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`;
    document.head.appendChild(script);
  }, []);

  return null;
}

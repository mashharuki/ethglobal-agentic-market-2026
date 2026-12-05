import { en } from "./en.ts";
import { ja, type MessageKey } from "./ja.ts";

// The pure part of i18n (no React): the two dictionaries, a translator for a locale, and the choice
// of the first locale. Kept apart so that plain modules and tests can use it.

export type Locale = "ja" | "en";
export type Vars = Record<string, string | number>;
export type Translate = (key: MessageKey, vars?: Vars) => string;

const DICTIONARIES: Record<Locale, Record<MessageKey, string>> = { ja, en };

export function translatorFor(locale: Locale): Translate {
  const dictionary = DICTIONARIES[locale];
  return (key, vars) =>
    dictionary[key].replace(/\{(\w+)\}/g, (whole, name: string) =>
      vars !== undefined && name in vars ? String(vars[name]) : whole,
    );
}

/** `?lang=en` wins, then the saved choice, then the browser's language (Japanese or English). */
export function detectLocale(search: string, saved: string | null, browser: string): Locale {
  const asked = new URLSearchParams(search).get("lang");
  for (const candidate of [asked, saved]) {
    if (candidate === "ja" || candidate === "en") return candidate;
  }
  return browser.toLowerCase().startsWith("ja") ? "ja" : "en";
}

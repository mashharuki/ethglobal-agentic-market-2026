import {
  createContext,
  Fragment,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { MessageKey } from "./ja.ts";
import {
  detectLocale,
  type Locale,
  type Translate,
  translatorFor,
  type Vars,
} from "./translate.ts";

// i18n for the site without a library: a provider that holds the locale (saved in the browser), a
// hook that gives `t` for plain text and `rich` for text with <b>, <code>, <em> or custom tags.

type TagRenderers = Record<string, (children: ReactNode) => ReactNode>;
const STORAGE_KEY = "fetchdog.lang";

const DEFAULT_TAGS: TagRenderers = {
  b: (children) => <strong>{children}</strong>,
  em: (children) => <em>{children}</em>,
  code: (children) => <code>{children}</code>,
};

interface I18nValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: Translate;
  /** Text with tags, as React nodes. Pass renderers for custom tags such as <hs>. */
  rich: (key: MessageKey, vars?: Vars, tags?: TagRenderers) => ReactNode;
  /** The locale tag for `toLocaleString`. */
  dateLocale: string;
}

const I18nContext = createContext<I18nValue | null>(null);

function renderRich(text: string, tags: TagRenderers): ReactNode {
  const parts: ReactNode[] = [];
  const pattern = /<(\w+)>(.*?)<\/\1>/g;
  let last = 0;
  let index = 0;
  for (const match of text.matchAll(pattern)) {
    const [whole, name = "", inner = ""] = match;
    if (match.index > last) parts.push(text.slice(last, match.index));
    const render = tags[name];
    parts.push(
      render === undefined ? (
        whole
      ) : (
        // biome-ignore lint/suspicious/noArrayIndexKey: the pieces of one string never reorder
        <Fragment key={index}>{render(inner)}</Fragment>
      ),
    );
    index += 1;
    last = match.index + whole.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function initialLocale(): Locale {
  let saved: string | null = null;
  try {
    saved = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    // storage can be blocked; the browser's language is used then
  }
  return detectLocale(window.location.search, saved, window.navigator.language);
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);
  const t = useMemo(() => translatorFor(locale), [locale]);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    const url = new URL(window.location.href);
    if (url.searchParams.has("lang")) {
      url.searchParams.set("lang", next);
      window.history.replaceState(window.history.state, "", url);
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // not saved, but the choice still applies to this visit
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = t("meta.title");
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute("content", t("meta.description"));
  }, [locale, t]);

  const value = useMemo<I18nValue>(
    () => ({
      locale,
      setLocale,
      t,
      rich: (key, vars, tags) => renderRich(t(key, vars), { ...DEFAULT_TAGS, ...tags }),
      dateLocale: locale === "ja" ? "ja-JP" : "en-US",
    }),
    [locale, setLocale, t],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (value === null) throw new Error("useI18n must be used inside I18nProvider");
  return value;
}

/** The JA / EN switch in the header. */
export function LangSwitch() {
  const { locale, setLocale, t } = useI18n();
  return (
    <div className="c--lang" data-locale={locale}>
      <span lang="ja" aria-hidden="true">
        日本語
      </span>
      <span lang="en" aria-hidden="true">
        EN
      </span>
      <input
        type="range"
        min={0}
        max={1}
        step={1}
        value={locale === "ja" ? 0 : 1}
        aria-label={t("lang.label")}
        aria-valuetext={locale === "ja" ? "日本語" : "English"}
        onChange={(event) => setLocale(event.target.valueAsNumber === 0 ? "ja" : "en")}
      />
    </div>
  );
}

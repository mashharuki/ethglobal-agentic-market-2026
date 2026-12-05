import { describe, expect, it } from "vitest";
import { missingLabel } from "../../../apps/web/src/author/form";
import { en } from "../../../apps/web/src/i18n/en";
import { ja } from "../../../apps/web/src/i18n/ja";
import { detectLocale, translatorFor } from "../../../apps/web/src/i18n/translate";
import { describeResolution } from "../../../apps/web/src/resolve/model";

// The site's two languages (Japanese and English) must say the same things: the same keys, the same
// {placeholders} and the same tags in every message, and a translator that fills them in.

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const tags = (text: string) => [...text.matchAll(/<(\w+)>/g)].map((m) => m[1]).sort();

describe("the dictionaries", () => {
  it("have exactly the same keys", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(ja).sort());
  });

  it("use the same {placeholders} and tags in every message", () => {
    for (const key of Object.keys(ja) as (keyof typeof ja)[]) {
      expect(placeholders(en[key]), `placeholders of ${key}`).toEqual(placeholders(ja[key]));
      expect(tags(en[key]), `tags of ${key}`).toEqual(tags(ja[key]));
    }
  });

  it("have no empty message", () => {
    for (const key of Object.keys(ja) as (keyof typeof ja)[]) {
      expect(en[key].trim(), key).not.toBe("");
      expect(ja[key].trim(), key).not.toBe("");
    }
  });
});

describe("translatorFor", () => {
  it("fills in the placeholders in both languages", () => {
    expect(translatorFor("ja")("common.version", { v: 2 })).toBe("版 2");
    expect(translatorFor("en")("common.version", { v: 2 })).toBe("v2");
  });

  it("leaves a placeholder that is not given as it is", () => {
    expect(translatorFor("en")("list.error")).toContain("{url}");
  });
});

describe("detectLocale", () => {
  it("prefers ?lang, then the saved choice, then the browser", () => {
    expect(detectLocale("?lang=en", "ja", "ja-JP")).toBe("en");
    expect(detectLocale("", "en", "ja-JP")).toBe("en");
    expect(detectLocale("", null, "ja-JP")).toBe("ja");
    expect(detectLocale("", null, "en-US")).toBe("en");
    expect(detectLocale("", null, "fr-FR")).toBe("en");
  });

  it("ignores a language it does not have", () => {
    expect(detectLocale("?lang=fr", "de", "ja")).toBe("ja");
  });
});

describe("the pure screens' text follows the language", () => {
  it("describeResolution speaks the chosen language and defaults to Japanese", () => {
    const outcome = { kind: "invalid_name" } as const;
    expect(describeResolution(outcome).summary).toBe(ja["model.invalid"]);
    expect(describeResolution(outcome, translatorFor("en")).summary).toBe(en["model.invalid"]);
  });

  it("missingLabel names a missing item in the chosen language", () => {
    expect(missingLabel("conditions.sdkVersion")).toBe("対象 SDK の版");
    expect(missingLabel("conditions.sdkVersion", translatorFor("en"))).toBe("SDK version");
    expect(missingLabel("something.unknown")).toBe("something.unknown");
  });
});

import type { CSSProperties } from "react";

// Small shared pieces for the screens: a colour derived from a name, the avatar, a short word for an
// article's thumbnail, and a helper for passing a CSS custom property from React.

// Hues that sit well with the Christmas green: greens and reds (a gold turns muddy next to the green).
const HUES = [150, 160, 172, 140, 355, 345, 8, 165];

/** One of a few hues, the same for the same text (for the thumbnail and the avatar colours). */
export function hueOf(text: string): number {
  let h = 0;
  for (const ch of text) h = (h * 31 + (ch.codePointAt(0) ?? 0)) % 997;
  return HUES[h % HUES.length] ?? 172;
}

/** `--i: 2` style custom properties (used to stagger the entrance animations). */
export const vars = (values: Record<string, string | number>): CSSProperties =>
  values as unknown as CSSProperties;

/** The first word of an SDK name, for the card's thumbnail: `@bloxchain/sdk` -> `Bloxchain`. */
export function thumbWord(sdk: string): string {
  const first = sdk.split(/[\s@/\-_.]+/).find((part) => part !== "") ?? "";
  const word = first.length > 10 ? first.slice(0, 10) : first;
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** The author's ENS name's first letter(s) in a coloured circle. */
export function Avatar({ name, large = false }: { name: string; large?: boolean }) {
  return (
    <span
      className={`c--avatar${large ? " c--avatar--lg" : ""}`}
      style={vars({ "--hue": hueOf(name) })}
      aria-hidden="true"
    >
      {name.slice(0, 1)}
    </span>
  );
}

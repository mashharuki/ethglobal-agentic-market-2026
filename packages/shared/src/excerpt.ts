import { z } from "zod";

export const ExcerptSchema = z.object({
  topics: z.array(z.string().trim().min(1).max(60)).max(5),
  excerpt: z.string().trim().min(1).max(480),
});
export type PublicExcerpt = z.infer<typeof ExcerptSchema>;

/** Suggest actual prose from the article. Code fences, images, URLs and headings are not leads. */
export function suggestExcerpt(markdown: string, topics: string[]): string {
  let fence = "";
  const lines: { text: string; topics: string[]; firsthand: boolean; index: number }[] = [];
  const prose = markdown.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, "");
  for (const raw of prose.split(/\r?\n/)) {
    const line = raw.trim();
    const marker = line.match(/^(`{3,}|~{3,})/)?.[1];
    if (marker) {
      if (!fence) fence = marker;
      else if (marker.startsWith(fence)) fence = "";
      continue;
    }
    const text = line.replace(/^[-*>]\s+/, "").trim();
    if (fence || !text || /^[#!|<[]|^https?:|^---/.test(text)) continue;
    const firsthand =
      /してみた|試した|確かめた|を確認(?:した|しました|[！。!]|$)|I (tested|verified|ran)|we (tested|verified|ran)/i.test(
        text,
      );
    const candidate = text.slice(0, 230);
    lines.push({
      text: candidate,
      topics: topics.filter(
        (topic) => topic && candidate.toLowerCase().includes(topic.toLowerCase()),
      ),
      firsthand,
      index: lines.length,
    });
  }
  const best: typeof lines = [];
  const covered = new Set<string>();
  for (let n = 0; n < 2; n++) {
    let winner: (typeof lines)[number] | undefined;
    let max = -1;
    for (const line of lines) {
      if (best.some((previous) => previous.text === line.text)) continue;
      const score =
        Number(line.firsthand) * 3 + line.topics.filter((topic) => !covered.has(topic)).length;
      if (score > max) {
        max = score;
        winner = line;
      }
    }
    if (!winner) break;
    best.push(winner);
    for (const topic of winner.topics) covered.add(topic);
  }
  return best
    .sort((a, b) => a.index - b.index)
    .map((line) => line.text)
    .join("\n");
}

export function excerptFromBody(excerpt: string, markdown: string): boolean {
  const lines = excerpt.split(/\r?\n/);
  return (
    lines.length <= 2 && lines.every((line) => line.trim().length > 0 && markdown.includes(line))
  );
}

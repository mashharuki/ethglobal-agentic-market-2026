export function Avatar({ name }: { name: string }) {
  return (
    <span className="c--avatar" aria-hidden="true">
      {name.slice(0, 1)}
    </span>
  );
}

/** Titles are plain text with optional inline code; links stay on the article row. */
export function ArticleTitle({ title }: { title: string }) {
  return Array.from(title.matchAll(/`([^`\n]+)`|[^`]+|`/g), (match) =>
    match[1] === undefined ? match[0] : <code key={match.index}>{match[1]}</code>,
  );
}

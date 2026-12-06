export function PendingStatus({ message }: { message: string }) {
  return (
    <div role="status" className="c--pendingStatus">
      {message && (
        <>
          <span className="c--spin" aria-hidden="true" />
          <span>{message}</span>
        </>
      )}
    </div>
  );
}

export function Avatar({ name }: { name: string }) {
  return (
    <span className="c--avatar" aria-hidden="true">
      {name.slice(0, 1)}
    </span>
  );
}

export function AuthorEnsLink({ name }: { name: string }) {
  return (
    <a
      className="c--authorEns"
      href={`https://sepolia.explorer.ens.domains/${encodeURIComponent(name)}`}
      target="_blank"
      rel="noopener noreferrer"
    >
      <Avatar name={name} />
      <span>{name}</span>
      <span aria-hidden="true">↗</span>
    </a>
  );
}

/** Titles are plain text with optional inline code; links stay on the article row. */
export function ArticleTitle({ title }: { title: string }) {
  return Array.from(title.matchAll(/`([^`\n]+)`|[^`]+|`/g), (match) =>
    match[1] === undefined ? match[0] : <code key={match.index}>{match[1]}</code>,
  );
}

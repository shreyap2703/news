/** Stands in for the photo of a story that has none: the publisher's initials and name on a tinted tile. */
export default function NoPicture({ source, className = '' }: { source: string; className?: string }) {
  const words = source.replace(/\s+on\s+msn$/i, '').split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word))
  const initials = words.slice(0, 2).map((word) => Array.from(word.replace(/^[^\p{L}\p{N}]+/u, ''))[0] ?? '').join('').toUpperCase()
  return (
    <div className={`no-picture ${className}`.trim()} aria-hidden="true">
      <span className="no-picture-initials">{initials || '📰'}</span>
      <span className="no-picture-source">{source}</span>
    </div>
  )
}

import { useId, useState } from 'react'

interface NotInterestedProps {
  source: string
  /** The interest that brought the story in, when the reader can stop following it here. */
  interest: string | null
  busy: boolean
  onHideSource: () => void
  onDropInterest: () => void
}

/** Lets the reader say why a recommended story is unwanted: its publisher, or the interest it came from. */
export default function NotInterested({ source, interest, busy, onHideSource, onDropInterest }: NotInterestedProps) {
  const [open, setOpen] = useState(false)
  const menuId = useId()
  const choose = (action: () => void) => {
    setOpen(false)
    action()
  }
  return (
    <span className="not-interested">
      <button type="button" className="button button-ghost button-small" aria-expanded={open} aria-controls={open ? menuId : undefined}
        disabled={busy} onClick={() => setOpen((value) => !value)}>
        <span aria-hidden="true">🚫</span> Not interested
      </button>
      {open && (
        <span id={menuId} className="not-interested-menu" role="group" aria-label="Why not interested">
          <button type="button" className="button button-ghost button-small" onClick={() => choose(onHideSource)}>
            Hide stories from {source}
          </button>
          {interest && (
            <button type="button" className="button button-ghost button-small" onClick={() => choose(onDropInterest)}>
              Stop following {interest}
            </button>
          )}
          <button type="button" className="text-link" onClick={() => setOpen(false)}>Cancel</button>
        </span>
      )}
    </span>
  )
}

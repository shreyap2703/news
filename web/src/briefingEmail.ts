import { useEffect, useState } from 'react'
import { fetchBriefingEmailStatus, type BriefingEmailStatus } from './api.ts'

/** Whether this server can send briefing emails. Null while that is not known yet, or when the API cannot be reached. */
export function useBriefingEmailStatus(): BriefingEmailStatus | null {
  const [status, setStatus] = useState<BriefingEmailStatus | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    // When the API cannot be reached, the email button's own request explains the problem.
    fetchBriefingEmailStatus(controller.signal).then(setStatus, () => {})
    return () => controller.abort()
  }, [])
  return status
}

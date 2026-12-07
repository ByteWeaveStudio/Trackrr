import { todayInTimezone } from '@trackrr/core'
import { useEffect, useState } from 'react'
import { useOrg } from './OrgProvider'

/** Today's date (YYYY-MM-DD) in the org's timezone; refreshes every minute. */
export function useToday(): string {
  const { timezone } = useOrg()
  const [today, setToday] = useState(() => todayInTimezone(timezone))
  useEffect(() => {
    setToday(todayInTimezone(timezone))
    const t = setInterval(() => setToday(todayInTimezone(timezone)), 60_000)
    return () => clearInterval(t)
  }, [timezone])
  return today
}

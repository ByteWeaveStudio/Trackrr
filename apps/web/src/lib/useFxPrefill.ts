import { useEffect, useState } from 'react'
import { fetchFxRate } from './fx'

export type FxState = 'idle' | 'loading' | 'unavailable'

/**
 * Prefills an exchange-rate field with today's ECB rate whenever a foreign
 * currency is chosen. `skip` keeps a stored rate (e.g. editing a record whose
 * currency hasn't changed). The user can always overwrite the value.
 */
export function useFxPrefill({
  active,
  currency,
  baseCurrency,
  skip,
  setRate,
}: {
  active: boolean
  currency: string
  baseCurrency: string
  skip?: boolean
  setRate: (rate: string, valid: boolean) => void
}): FxState {
  const [state, setState] = useState<FxState>('idle')
  useEffect(() => {
    if (!active || currency === baseCurrency || skip) {
      setState('idle')
      return
    }
    let cancelled = false
    setState('loading')
    // Never leave a stale rate (like the default 1) in place for a new currency.
    setRate('', false)
    void fetchFxRate(currency, baseCurrency).then((rate) => {
      if (cancelled) return
      setState(rate === null ? 'unavailable' : 'idle')
      setRate(rate === null ? '' : String(Math.round(rate * 1e6) / 1e6), rate !== null)
    })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, currency, baseCurrency, skip])
  return state
}

export function fxHint(state: FxState): string {
  return state === 'loading'
    ? 'Fetching today’s rate…'
    : state === 'unavailable'
      ? 'No published rate for this pair; enter it manually.'
      : 'Prefilled with today’s ECB rate. Edit if needed.'
}

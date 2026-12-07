/**
 * Exchange rates from Frankfurter (ECB reference rates, free, CORS-enabled).
 * Returns null when the pair isn't covered (e.g. AED, SAR) — the user then
 * types the rate. Cached per pair for the session.
 */
const cache = new Map<string, Promise<number | null>>()

export function fetchFxRate(from: string, to: string): Promise<number | null> {
  if (from === to) return Promise.resolve(1)
  const key = `${from}:${to}`
  let pending = cache.get(key)
  if (!pending) {
    pending = fetch(`https://api.frankfurter.dev/v1/latest?base=${from}&symbols=${to}`)
      .then(async (res) => {
        if (!res.ok) return null
        const body = (await res.json()) as { rates?: Record<string, number> }
        const rate = body.rates?.[to]
        return typeof rate === 'number' && rate > 0 ? rate : null
      })
      .catch(() => null)
    pending.then((r) => r === null && cache.delete(key))
    cache.set(key, pending)
  }
  return pending
}

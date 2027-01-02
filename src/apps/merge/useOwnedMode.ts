import { useEffect, useState } from 'react'

/**
 * How what you own counts, in both Merges tabs (shared): 'free' no cost (used first, nothing to pay), 'sell' at what
 * it would sell for (its price ÷ 1.05, after the 5% fee; the best way may sell it and buy instead), 'market' as if you
 * owned nothing (everything at the market price; the owned lists stay as they are).
 * Stored under the old "consider selling" key: '0' (or nothing) no cost, '1' sell value, 'market' market price.
 */
export type OwnedMode = 'free' | 'sell' | 'market'
const LS_OWNED_MODE = 'roller_parts_consider_selling'
const EVENT = 'rt-owned-mode'
const read = (): OwnedMode => {
  try { const v = localStorage.getItem(LS_OWNED_MODE); return v === '1' ? 'sell' : v === 'market' ? 'market' : 'free' } catch { return 'free' }
}

export function useOwnedMode(): [OwnedMode, (m: OwnedMode) => void] {
  const [mode, setMode] = useState<OwnedMode>(read)
  useEffect(() => {
    const on = () => setMode(read())
    window.addEventListener(EVENT, on)
    return () => window.removeEventListener(EVENT, on)
  }, [])
  const set = (m: OwnedMode) => {
    try { localStorage.setItem(LS_OWNED_MODE, m === 'sell' ? '1' : m === 'market' ? 'market' : '0') } catch { /* ignore */ }
    setMode(m)
    window.dispatchEvent(new Event(EVENT))
  }
  return [mode, set]
}

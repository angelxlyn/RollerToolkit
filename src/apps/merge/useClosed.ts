import { useState } from 'react'

/** whether one folding section of the Merges tabs is closed (see Collapse.tsx); remembered in the browser */
const LS_CLOSED = 'rt_merge_closed'
const readClosed = (): string[] => { try { const v = JSON.parse(localStorage.getItem(LS_CLOSED) ?? '[]'); return Array.isArray(v) ? v : [] } catch { return [] } }

export function useClosed(key: string): [boolean, () => void] {
  const [closed, setClosed] = useState(() => readClosed().includes(key))
  const toggle = () => setClosed(c => {
    const set = new Set(readClosed())
    if (c) set.delete(key); else set.add(key)
    try { localStorage.setItem(LS_CLOSED, JSON.stringify([...set])) } catch { /* ignore */ }
    return !c
  })
  return [closed, toggle]
}

import { useEffect, useState } from 'react'
import { ICON_URL } from './assets'

/** The desktop widgets the Start menu and the taskbar search can open (opening the Goal widget also puts it on the desktop). */
export type WidgetId = 'bonus_quest' | 'promocode' | 'goal'
export const WIDGETS: { id: WidgetId; title: string; keywords: string; icon?: string }[] = [
  { id: 'bonus_quest', title: 'Bonus quest', keywords: 'daily quest reward', icon: ICON_URL.bonus_quest },
  { id: 'promocode', title: 'Promo code', keywords: 'promocode code redeem', icon: ICON_URL.promocode },
  { id: 'goal', title: 'Goal', keywords: 'goal target balance earnings', icon: ICON_URL.goal },
]

const EVENT = 'rt-open-widget'
/** open a widget's card (or, if it's pinned, make it flash so it's easy to spot) */
export const openWidget = (id: WidgetId) => {
  if (id === 'goal' && !readGoalVisible()) {
    // the Goal widget isn't on the desktop yet: put it there, then open it once it has appeared
    setGoalVisible(true)
    setTimeout(() => window.dispatchEvent(new CustomEvent(EVENT, { detail: id })), 50)
    return
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: id }))
}
/** in a widget: run `onOpen` when the Start menu or the search asks for it */
export function useWidgetOpen(id: WidgetId, onOpen: () => void) {
  useEffect(() => {
    const on = (e: Event) => { if ((e as CustomEvent<string>).detail === id) onOpen() }
    window.addEventListener(EVENT, on)
    return () => window.removeEventListener(EVENT, on)
  })
}

// ── Goal widget: on the desktop only when switched on in the Earnings Calculator ──
const LS_GOAL_VISIBLE = 'rollertoolkit_goal_visible'
const GOAL_EVENT = 'rt-goal-visible'
const readGoalVisible = () => { try { return localStorage.getItem(LS_GOAL_VISIBLE) === '1' } catch { return false } }
export function setGoalVisible(v: boolean) {
  try { localStorage.setItem(LS_GOAL_VISIBLE, v ? '1' : '0') } catch { /* ignore */ }
  window.dispatchEvent(new Event(GOAL_EVENT))
}
export function useGoalVisible(): [boolean, (v: boolean) => void] {
  const [v, setV] = useState(readGoalVisible)
  useEffect(() => {
    const on = () => setV(readGoalVisible())
    window.addEventListener(GOAL_EVENT, on)
    window.addEventListener('storage', on)
    return () => { window.removeEventListener(GOAL_EVENT, on); window.removeEventListener('storage', on) }
  }, [])
  return [v, setGoalVisible]
}

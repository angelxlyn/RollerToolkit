import { useEffect, useRef } from 'react'

/**
 * Telling an app what to show when it's opened from somewhere else (the taskbar search opening Miner Collection on
 * one miner, or Expedition on one hamster). The sender leaves the target here and opens the app's window; the app
 * takes it when it starts, or straight away if its window was already open.
 */
export type AppTargets = {
  miners: { name: string }
  hamsters: { id: string }
  merge: { minerId: string; rarity?: string }   // rarity: the one to merge up to (Miner Collection's chosen rarity)
}
type TargetApp = keyof AppTargets

const EVENT = 'rt-app-target'
const pending = new Map<TargetApp, unknown>()

export function sendToApp<A extends TargetApp>(app: A, target: AppTargets[A]) {
  pending.set(app, target)
  window.dispatchEvent(new CustomEvent(EVENT, { detail: app }))
}

/** call `onTarget` with each target sent to this app (one waiting from before the app started included) */
export function useAppTarget<A extends TargetApp>(app: A, onTarget: (target: AppTargets[A]) => void) {
  const handler = useRef(onTarget)
  handler.current = onTarget
  useEffect(() => {
    const take = () => {
      if (!pending.has(app)) return
      const t = pending.get(app) as AppTargets[A]
      pending.delete(app)
      handler.current(t)
    }
    take()
    const on = (e: Event) => { if ((e as CustomEvent<string>).detail === app) take() }
    window.addEventListener(EVENT, on)
    return () => window.removeEventListener(EVENT, on)
  }, [app])
}

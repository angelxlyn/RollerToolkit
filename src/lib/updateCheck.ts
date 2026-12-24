import { useEffect, useRef, useState } from 'react'

/**
 * Tells the site when a newer version is live, so visitors can reload instead of hitting an app that won't open.
 * Each build stamps its version into the code (__APP_VERSION__) and into /version.json (see vite.config.ts).
 *  - every few minutes, and when the tab comes back into view, /version.json is checked against this copy's version
 *  - an app's file failing to load (the old file is gone after a deploy) shows the notice straight away
 * Only on the live site: the dev server has no version.json.
 */
declare const __APP_VERSION__: string

const CHECK_EVERY_MS = 5 * 60 * 1000

export function useUpdateAvailable() {
  const [newer, setNewer] = useState<string | null>(null)   // the newer version seen, or 'broken' after a failed app file
  const [dismissed, setDismissed] = useState<string | null>(null)
  const lastCheck = useRef(0)

  useEffect(() => {
    if (!import.meta.env.PROD) return
    const check = async () => {
      if (Date.now() - lastCheck.current < 30_000) return      // returning to the tab often: at most twice a minute
      lastCheck.current = Date.now()
      try {
        const r = await fetch('/version.json', { cache: 'no-store' })
        if (!r.ok) return
        const v = String((await r.json())?.version ?? '')
        if (v && v !== __APP_VERSION__) setNewer(v)
      } catch { /* offline: try again later */ }
    }
    const onVisible = () => { if (document.visibilityState === 'visible') check() }
    // an app's file couldn't load: almost always a new version replacing this one
    const onPreloadError = () => setNewer('broken')
    const timer = window.setInterval(check, CHECK_EVERY_MS)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('vite:preloadError', onPreloadError)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('vite:preloadError', onPreloadError)
    }
  }, [])

  // "Later" hides it for that version; a failed app file always brings it back (that app can't open until a reload)
  const show = newer !== null && (newer === 'broken' || newer !== dismissed)
  return {
    show,
    broken: newer === 'broken',
    reload: () => window.location.reload(),
    later: () => { setDismissed(newer); if (newer === 'broken') setNewer(null) },
  }
}

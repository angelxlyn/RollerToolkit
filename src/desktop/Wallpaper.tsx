import { memo, useMemo } from 'react'
import { WALLPAPERS, DEFAULT_WALLPAPER_ID } from './assets'
import { PREF_WALLPAPER, PREF_WALLPAPER_FIT, PREF_WALLPAPER_POS, PREF_WALLPAPER_POS_PHONE, usePref, type WallpaperFit, type FocusPoint, focusStyle } from './prefs'
import { TASKBAR_H } from './windowStore'
import { USER_PREFIX, useUserWallpapers } from './userWallpapers'

/** Bottom layer: only the picture. Nothing else on the desktop depends on it.
 *  `cover`: always fill the area, whatever the Fit setting (the phone home screen, where it spans the pages). */
export const WallpaperLayer = memo(function WallpaperLayer({ cover = false }: { cover?: boolean }) {
  const [id] = usePref(PREF_WALLPAPER, DEFAULT_WALLPAPER_ID)
  const [fit] = usePref<WallpaperFit>(PREF_WALLPAPER_FIT, 'fit')
  const [deskFocus] = usePref<Record<string, FocusPoint>>(PREF_WALLPAPER_POS, {})
  const [phoneFocus] = usePref<Record<string, FocusPoint>>(PREF_WALLPAPER_POS_PHONE, {})
  const focus = cover ? phoneFocus : deskFocus
  const user = useUserWallpapers()
  const isUser = id.startsWith(USER_PREFIX)
  // an uploaded wallpaper (kept in this browser), or one of the included ones
  const userUrl = isUser ? user.list.find(w => w.id === id)?.url ?? null : null
  const waiting = isUser && !user.ready
  const included = WALLPAPERS.find(w => w.id === id) ?? WALLPAPERS.find(w => w.id === DEFAULT_WALLPAPER_ID)!
  const wp = userUrl ? { url: userUrl } : included
  if (waiting) return <div className="absolute inset-0 z-0 bg-tint-140a2e" aria-hidden="true" />
  return (
    <div className="absolute inset-0 z-0 overflow-hidden bg-tint-140a2e" aria-hidden="true">
      {wp.url
        ? fit === 'fill' || cover
          ? <img src={wp.url} alt="" draggable={false} className="h-full w-full object-cover select-none"
              style={focusStyle(focus[id])} />
          : (
            <>
              {/* the same picture, blurred, fills any gap when the screen is a different shape */}
              <img src={wp.url} alt="" draggable={false} className="absolute inset-0 h-full w-full object-cover scale-110 blur-2xl opacity-70 select-none" />
              {/* whole picture, above the taskbar */}
              <img src={wp.url} alt="" draggable={false} className="absolute inset-x-0 top-0 w-full object-contain select-none" style={{ height: `calc(100% - ${TASKBAR_H}px)` }} />
            </>
          )
        : <PurpleNight />}
    </div>
  )
})

/** Built-in wallpaper drawn in SVG, used until a picture is added to src/assets/wallpapers. */
export function PurpleNight({ className = 'h-full w-full' }: { className?: string }) {
  const stars = useMemo(() => {
    let seed = 42
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    return Array.from({ length: 110 }, () => ({ x: rnd() * 1600, y: rnd() * 560, r: rnd() < 0.08 ? 2.2 : rnd() * 1.1 + 0.4, o: 0.35 + rnd() * 0.65 }))
  }, [])
  return (
    <svg className={className} style={{ filter: 'hue-rotate(var(--hue-shift, 0deg)) saturate(var(--theme-sat, 1))' }} viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="pn-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1a0b45" />
          <stop offset="0.55" stopColor="#3b1580" />
          <stop offset="1" stopColor="#6a2fb8" />
        </linearGradient>
        <radialGradient id="pn-moon-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#f0c8ff" stopOpacity="0.55" />
          <stop offset="1" stopColor="#f0c8ff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="pn-far" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5a2aa6" />
          <stop offset="1" stopColor="#3a1878" />
        </linearGradient>
        <linearGradient id="pn-near" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2c1060" />
          <stop offset="1" stopColor="#170735" />
        </linearGradient>
      </defs>
      <rect width="1600" height="900" fill="url(#pn-sky)" />
      {stars.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={s.r} fill="#f3e8ff" opacity={s.o} />)}
      <circle cx="1290" cy="190" r="230" fill="url(#pn-moon-glow)" />
      <circle cx="1290" cy="190" r="105" fill="#f4dcff" />
      <circle cx="1255" cy="160" r="18" fill="#e3bdf7" opacity="0.7" />
      <circle cx="1320" cy="225" r="26" fill="#e3bdf7" opacity="0.6" />
      <circle cx="1330" cy="150" r="10" fill="#e3bdf7" opacity="0.6" />
      <path d="M0 640 L180 520 L320 600 L520 440 L700 590 L880 470 L1060 600 L1240 500 L1420 590 L1600 520 L1600 900 L0 900 Z" fill="url(#pn-far)" opacity="0.9" />
      <path d="M0 740 L140 660 L300 720 L460 640 L640 730 L820 670 L1000 750 L1180 680 L1360 740 L1600 660 L1600 900 L0 900 Z" fill="url(#pn-near)" />
      <g fill="#e879f9" opacity="0.55">
        <circle cx="70" cy="700" r="60" /><circle cx="140" cy="660" r="45" /><circle cx="30" cy="640" r="40" />
        <circle cx="1540" cy="640" r="70" /><circle cx="1470" cy="690" r="50" /><circle cx="1580" cy="560" r="45" />
      </g>
      <g fill="#f5d0fe" opacity="0.5">
        <circle cx="110" cy="690" r="22" /><circle cx="1510" cy="620" r="26" />
      </g>
    </svg>
  )
}

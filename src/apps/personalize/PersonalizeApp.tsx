import { useEffect, useRef, useState, type ReactNode, type PointerEvent as RPointerEvent } from 'react'
import { Check, ImagePlus, Trash2, AlertTriangle, Move, ZoomIn, ZoomOut, Image as ImageIcon, Palette, LayoutGrid, Monitor, ChevronDown } from 'lucide-react'
import { cn } from '../../lib/utils'
import { WALLPAPERS, DEFAULT_WALLPAPER_ID } from '../../desktop/assets'
import { PREF_WALLPAPER, PREF_WALLPAPER_FIT, PREF_WALLPAPER_POS, PREF_WALLPAPER_POS_PHONE, PREF_ICON_SIZE, PREF_SHOW_ICONS, PREF_LAYOUT, useStartApp, usePref, type LayoutPref, type WallpaperFit, type FocusPoint, type IconSize, focusStyle } from '../../desktop/prefs'
import { PurpleNight } from '../../desktop/Wallpaper'
import { addUserWallpapers, deleteUserWallpaper, useUserWallpapers, MAX_UPLOAD_MB } from '../../desktop/userWallpapers'
import { TASKBAR_H } from '../../desktop/windowStore'
import { THEMES, DEFAULT_THEME, PREF_THEME, applyTheme, themeById } from '../../theme/theme'
import { usePhoneShellInfo } from '../../mobile/shellContext'
import { START_OPTIONS } from '../registry'

/*
 * Personalize, laid out like a system settings page: a preview of the desktop on top, then cards of settings.
 * Each card has an icon, a title and a line about it, with its control on the right; Background opens up
 * to the wallpapers, the photo upload and the picture fit.
 */

/** a settings card: icon, title and description on the left, a control on the right; can open to show more */
function SettingCard({ icon: Icon, title, desc, control, children, open, onToggle }: {
  icon: typeof ImageIcon; title: string; desc?: string; control?: ReactNode; children?: ReactNode
  open?: boolean; onToggle?: () => void
}) {
  const expandable = !!children && !!onToggle
  return (
    <div className="overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.04]">
      <div className={cn('flex items-center gap-4 px-4 py-3.5', expandable && 'cursor-pointer hover:bg-white/[0.03]')}
        onClick={expandable ? onToggle : undefined}>
        <Icon className="h-5 w-5 shrink-0 text-slate-300" />
        <div className="min-w-0 flex-1">
          <p className="text-sm text-white">{title}</p>
          {desc && <p className="text-xs text-slate-400">{desc}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2" onClick={e => e.stopPropagation()}>
          {control}
          {expandable && (
            <button type="button" onClick={onToggle} aria-expanded={open} aria-label={open ? 'Collapse' : 'Expand'}
              className="rounded-md p-1.5 text-slate-300 hover:bg-white/10"><ChevronDown className={cn('h-4 w-4 transition-transform', open && 'rotate-180')} /></button>
          )}
        </div>
      </div>
      {expandable && open && <div className="divide-y divide-white/[0.06] border-t border-white/[0.06]">{children}</div>}
    </div>
  )
}

/** one row inside an opened card: a label on the left, its control on the right (or content below) */
function SubRow({ label, desc, control, children, compact = false }: { label: string; desc?: string; control?: ReactNode; children?: ReactNode; compact?: boolean }) {
  return (
    <div className={cn('space-y-2.5 py-3 pr-4', compact ? 'pl-4' : 'pl-[3.25rem]')}>
      <div className={cn('flex gap-3', compact ? 'flex-wrap items-center' : 'items-center')}>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-slate-100">{label}</p>
          {desc && <p className="text-xs text-slate-400">{desc}</p>}
        </div>
        {control}
      </div>
      {children}
    </div>
  )
}

/** a dropdown in the settings style */
function Select<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: [T, string][]; label: string }) {
  return (
    <select value={value} onChange={e => onChange(e.target.value as T)} aria-label={label}
      className="h-9 min-w-[140px] rounded-lg border border-white/10 bg-white/[0.06] px-3 text-sm text-white focus:border-purple-400 focus:outline-none [&>option]:bg-tint-1a1328">
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  )
}

/** an on/off switch */
function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className="flex items-center gap-2.5 text-sm text-slate-300">
      <span className="w-6 text-right">{on ? 'On' : 'Off'}</span>
      <span className={cn('relative h-5 w-10 rounded-full border transition-colors', on ? 'border-purple-400 bg-purple-500' : 'border-slate-500 bg-transparent')}>
        <span className={cn('absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full transition-all', on ? 'left-[22px] bg-white' : 'left-[3px] bg-slate-300')} />
      </span>
    </button>
  )
}

/** a small picture of the desktop as it looks now: the wallpaper, a window in the theme's colours, the taskbar */
function DesktopPreview({ url, fit, focus }: { url: string | null; fit: WallpaperFit; focus: FocusPoint }) {
  return (
    <div className="w-full max-w-[300px] rounded-xl border border-white/10 bg-black p-1 shadow-xl">
      <div className="relative aspect-video overflow-hidden rounded-[9px] bg-slate-900">
        {url
          ? <img src={url} alt="" className={cn('h-full w-full', fit === 'fill' ? 'object-cover' : 'object-contain')} style={fit === 'fill' ? focusStyle(focus) : undefined} />
          : <PurpleNight />}
        {/* a window */}
        <div className="absolute right-[12%] top-[16%] w-[38%] rounded-md bg-tint-1a1328/95 p-2 shadow-lg">
          <div className="mb-1.5 h-1.5 w-full rounded-full bg-gradient-to-r from-purple-500 to-fuchsia-500" />
          {[100, 85, 92, 60].map((w, i) => <div key={i} className="mb-1 h-[3px] rounded-full bg-white/50" style={{ width: `${w}%` }} />)}
          <div className="ml-auto mt-2 h-2 w-1/3 rounded-sm bg-purple-400" />
        </div>
        {/* the taskbar */}
        <div className="absolute inset-x-0 bottom-0 h-[9%] bg-black/55" />
      </div>
    </div>
  )
}

/** the phone / tablet home screen as it looks now: the wallpaper filling the screen, a few app icons */
function PhonePreview({ url, focus, tablet, colors, span }: { url: string | null; focus: FocusPoint; tablet: boolean; colors: [string, string]; span: number }) {
  return (
    <div className={cn('rounded-[22px] border border-white/15 bg-black p-1.5 shadow-xl', tablet ? 'w-[200px]' : 'w-[120px]')}>
      <div className={cn('relative overflow-hidden rounded-[16px] bg-slate-900', tablet ? 'aspect-[3/4]' : 'aspect-[9/19]')}>
        {/* page 1: the left part of the wallpaper, which is span screens wide */}
        <div className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${span * 100}%` }}>
          {url ? <img src={url} alt="" className="h-full w-full object-cover" style={focusStyle(focus)} /> : <PurpleNight />}
        </div>
        {/* a few app icons in the theme's colours */}
        <div className={cn('absolute inset-x-0 top-[14%] grid gap-[8%] px-[10%]', tablet ? 'grid-cols-6' : 'grid-cols-4')}>
          {Array.from({ length: tablet ? 12 : 8 }, (_, i) => (
            <span key={i} className="aspect-square rounded-[28%] opacity-90 shadow" style={{ background: `linear-gradient(135deg, ${colors[0]}, ${colors[1]})` }} />
          ))}
        </div>
      </div>
    </div>
  )
}

/**
 * Fill screen crops the picture to the screen's shape; this lets you choose which part shows.
 * A screen-shaped frame shows exactly what the desktop will show: drag the picture inside it, and
 * zoom in or out with the slider or the mouse wheel.
 */
const MAX_ZOOM = 4
function CropPicker({ url, value, onChange, span }: { url: string; value: FocusPoint; onChange: (p: FocusPoint) => void; span?: number }) {
  const frame = useRef<HTMLDivElement>(null)
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null)
  const drag = useRef<{ sx: number; sy: number; start: FocusPoint } | null>(null)
  useEffect(() => {
    setNatural(null)
    const img = new Image()
    img.onload = () => setNatural({ w: img.naturalWidth, h: img.naturalHeight })
    img.src = url
  }, [url])
  // the screen's shape; on the phone layout the whole wallpaper strip (span screens wide), page 1 on its left
  const ratio = (window.innerWidth / Math.max(1, window.innerHeight)) * (span ?? 1)

  const zoom = Math.max(1, value.zoom ?? 1)
  // how far the (zoomed) picture overflows the frame, so a drag of that many px moves 0% → 100%
  const overflow = () => {
    const el = frame.current
    if (!el || !natural) return { x: 0, y: 0 }
    const fw = el.clientWidth, fh = el.clientHeight
    const scale = Math.max(fw / natural.w, fh / natural.h) * zoom
    return { x: natural.w * scale - fw, y: natural.h * scale - fh }
  }
  const setZoom = (z: number) => onChange({ ...value, zoom: Math.round(Math.min(MAX_ZOOM, Math.max(1, z)) * 100) / 100 })
  // mouse wheel over the frame zooms (the page doesn't scroll while you do)
  useEffect(() => {
    const el = frame.current
    if (!el) return
    const onWheel = (e: WheelEvent) => { e.preventDefault(); setZoom(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)) }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  })
  const clamp = (v: number) => Math.min(100, Math.max(0, v))
  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* keep dragging without capture */ }
    drag.current = { sx: e.clientX, sy: e.clientY, start: value }
  }
  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    const o = overflow()
    onChange({
      ...value,
      x: o.x > 0 ? clamp(d.start.x - ((e.clientX - d.sx) / o.x) * 100) : 50,
      y: o.y > 0 ? clamp(d.start.y - ((e.clientY - d.sy) / o.y) * 100) : 50,
    })
  }
  return (
    <div className="space-y-2">
      <div
        ref={frame} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}
        className="relative w-full max-w-md overflow-hidden rounded-xl border-2 border-fuchsia-400/60 bg-slate-900 cursor-grab active:cursor-grabbing touch-none select-none"
        style={{ aspectRatio: String(ratio) }}
        title="Drag to move, scroll to zoom"
      >
        <img src={url} alt="" draggable={false} className="h-full w-full object-cover pointer-events-none" style={focusStyle(value)} />
        {span ? (
          /* page 1 is the bright part; the rest shows as you swipe to the other pages */
          span > 1 && <>
            <div className="absolute inset-y-0 right-0 bg-black/55" style={{ left: `${100 / span}%` }} />
            <div className="absolute inset-y-0 left-0 border-r-2 border-dashed border-white/80" style={{ width: `${100 / span}%` }} />
            <span className="absolute bottom-2 left-2 rounded bg-black/55 px-1.5 py-0.5 text-[11px] font-semibold text-white">Page 1</span>
            <span className="absolute bottom-2 right-2 rounded bg-black/55 px-1.5 py-0.5 text-[11px] text-slate-200">Other pages →</span>
          </>
        ) : (
        /* where the taskbar will be */
        <div className="absolute inset-x-0 bottom-0 bg-black/40 border-t border-white/20" style={{ height: `${(TASKBAR_H / window.innerHeight) * 100}%` }} />
        )}
        <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-md bg-black/55 px-1.5 py-0.5 text-[11px] text-white"><Move className="h-3 w-3" />{span ? 'Drag to move · slider to zoom' : 'Drag to move · scroll to zoom'}</span>
      </div>
      <div className="flex w-full max-w-md items-center gap-2">
        <button type="button" onClick={() => setZoom(zoom / 1.25)} disabled={zoom <= 1} title="Zoom out" className="p-1 rounded text-slate-300 hover:text-white disabled:opacity-30"><ZoomOut className="h-4 w-4" /></button>
        <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={zoom} onChange={e => setZoom(Number(e.target.value))} aria-label="Zoom" className="flex-1 accent-fuchsia-500" />
        <button type="button" onClick={() => setZoom(zoom * 1.25)} disabled={zoom >= MAX_ZOOM} title="Zoom in" className="p-1 rounded text-slate-300 hover:text-white disabled:opacity-30"><ZoomIn className="h-4 w-4" /></button>
        <span className="w-10 text-right text-xs text-slate-300 tabular-nums">{zoom.toFixed(1)}×</span>
      </div>
      <p className="text-[11px] text-slate-400">{span
        ? (span > 1 ? 'The bright part is your first page. The picture slides left as you swipe to the next pages.' : 'This frame is your screen.')
        : "This frame is your screen's shape. The dark strip is the taskbar."}</p>
    </div>
  )
}

export default function PersonalizeApp() {
  // in the phone / tablet layout: its own preview, no desktop-only settings (fit, desktop icons, About at start)
  const shell = usePhoneShellInfo()
  const phone = shell !== null
  const span = shell?.wallSpan ?? 1
  const tablet = phone && typeof window !== 'undefined' && window.innerWidth >= 600
  const [current, setCurrent] = usePref(PREF_WALLPAPER, DEFAULT_WALLPAPER_ID)
  const [fit, setFit] = usePref<WallpaperFit>(PREF_WALLPAPER_FIT, 'fit')
  const [deskFocus, setDeskFocus] = usePref<Record<string, FocusPoint>>(PREF_WALLPAPER_POS, {})
  const [phoneFocus, setPhoneFocus] = usePref<Record<string, FocusPoint>>(PREF_WALLPAPER_POS_PHONE, {})
  const [theme, setTheme] = usePref<string>(PREF_THEME, DEFAULT_THEME)
  const [iconSize, setIconSize] = usePref<IconSize>(PREF_ICON_SIZE, 'medium')
  const [showIcons, setShowIcons] = usePref<boolean>(PREF_SHOW_ICONS, true)
  const [startApp, setStartApp] = useStartApp()
  const [layoutPref, setLayoutPref] = usePref<LayoutPref>(PREF_LAYOUT, 'auto')
  const user = useUserWallpapers()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [bgOpen, setBgOpen] = useState(true)
  const fileInput = useRef<HTMLInputElement>(null)
  // the wallpaper strip: a mouse wheel over it scrolls it sideways
  const stripRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = stripRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
      e.preventDefault(); el.scrollLeft += e.deltaY
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  })

  const known = WALLPAPERS.some(w => w.id === current) || user.list.some(w => w.id === current)
  const selectedId = known || !user.ready ? current : DEFAULT_WALLPAPER_ID
  // the picture on the desktop now (the built-in drawn one has none to crop)
  const currentUrl = user.list.find(w => w.id === selectedId)?.url ?? WALLPAPERS.find(w => w.id === selectedId)?.url ?? null
  // the phone layout keeps its own choice (its wallpaper is a wide strip across the pages, not one screen)
  const focus = phone ? phoneFocus : deskFocus
  const setFocus = phone ? setPhoneFocus : setDeskFocus
  const currentFocus = focus[selectedId] ?? { x: 50, y: 50 }
  const themeNow = themeById(theme)

  const upload = async (files: FileList | null) => {
    if (!files?.length) return
    setBusy(true); setError(null)
    try {
      const ids = await addUserWallpapers([...files])
      if (ids[0]) setCurrent(ids[0]) // use the first new upload right away
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed.')
    } finally {
      setBusy(false)
      if (fileInput.current) fileInput.current.value = ''
    }
  }
  const remove = async (id: string) => {
    await deleteUserWallpaper(id)
    if (id === current) setCurrent(DEFAULT_WALLPAPER_ID)
  }

  // every wallpaper as a small picture: yours first (with a delete button), then the included ones
  const thumb = (id: string, name: string, pic: ReactNode, onDelete?: () => void) => {
    const on = selectedId === id
    return (
      <div key={id} className="group relative shrink-0 snap-start">
        <button type="button" onClick={() => setCurrent(id)} aria-pressed={on} title={name}
          className={cn('block overflow-hidden rounded-md outline', phone ? (tablet ? 'h-[120px] w-[90px]' : 'h-[110px] w-[62px]') : 'h-[100px] w-[160px]', ' outline-2 outline-offset-2 transition',
            on ? 'outline-purple-400' : 'outline-transparent hover:outline-white/30')}>
          {pic}
          {on && <span className="absolute bottom-1 right-1 grid h-5 w-5 place-items-center rounded-full bg-purple-500"><Check className="h-3.5 w-3.5 text-white" /></span>}
        </button>
        {onDelete && (
          <button type="button" onClick={onDelete} aria-label={`Delete ${name}`} title="Delete"
            className="absolute left-1 top-1 grid h-6 w-6 place-items-center rounded-full border border-white/20 bg-black/60 text-slate-200 opacity-100 transition-opacity hover:bg-red-500 hover:text-white focus:opacity-100 sm:opacity-0 group-hover:opacity-100">
            <Trash2 className="h-3 w-3" />
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5 pb-4">
      <h2 className={cn('font-display font-bold text-white', phone ? 'text-xl' : 'text-2xl')}>Personalization</h2>

      <div className="flex flex-wrap items-center gap-4">
        {phone ? <PhonePreview url={currentUrl} focus={currentFocus} tablet={tablet} span={span} colors={[themeNow.main[500], themeNow.second[400]]} /> : <DesktopPreview url={currentUrl} fit={fit} focus={currentFocus} />}
        <div className="space-y-1 text-sm">
          <p className="text-slate-400">Wallpaper</p>
          <p className="font-semibold text-white">{user.list.find(w => w.id === selectedId)?.name ?? WALLPAPERS.find(w => w.id === selectedId)?.name ?? 'Night Glow'}</p>
          <p className="pt-2 text-slate-400">Theme</p>
          <p className="flex items-center gap-2 font-semibold text-white">
            <span className="h-4 w-4 rounded-full" style={{ background: `linear-gradient(135deg, ${themeNow.main[500]}, ${themeNow.second[400]})` }} />{themeNow.name}
          </p>
        </div>
      </div>

      <div className="space-y-1.5">
        <SettingCard icon={ImageIcon} title="Personalize your background" desc="Your wallpapers are saved in this browser only."
          open={bgOpen} onToggle={() => setBgOpen(o => !o)}>
          <SubRow label="Wallpapers" compact={phone}>
            {/* one row; scroll sideways for more (the wheel scrolls it sideways too) */}
            <div ref={stripRef} className="-mx-1.5 flex snap-x scroll-px-1.5 gap-3 overflow-x-auto px-1.5 pb-2 pt-1.5 [scrollbar-width:thin]">
              {user.list.map(w => thumb(w.id, w.name, <img src={w.url} alt="" className="h-full w-full object-cover" />, () => remove(w.id)))}
              {WALLPAPERS.map(w => thumb(w.id, w.name, w.thumb ? <img src={w.thumb} alt="" className="h-full w-full object-cover" loading="lazy" /> : <PurpleNight />))}
            </div>
          </SubRow>
          <SubRow label="Choose a photo" desc={`PNG, JPG or WebP up to ${MAX_UPLOAD_MB} MB`} compact={phone}
            control={
              <button type="button" onClick={() => fileInput.current?.click()} disabled={busy}
                className="inline-flex h-9 items-center gap-2 rounded-lg border border-white/10 bg-white/[0.06] px-3.5 text-sm text-white hover:bg-white/10 disabled:opacity-60">
                {busy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : <ImagePlus className="h-4 w-4" />}
                {busy ? 'Adding…' : 'Browse photos'}
              </button>
            }>
            {error && <p className="flex items-start gap-1.5 text-xs text-amber-300"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{error}</p>}
          </SubRow>
          {phone ? (
            <SubRow label="Choose what shows on your home screen" desc={currentUrl ? 'Drag the picture to pick what your first page shows.' : undefined} compact>
              {currentUrl
                ? <CropPicker url={currentUrl} value={currentFocus} span={span}
                    onChange={p => setFocus({ ...focus, [selectedId]: { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, zoom: p.zoom ?? 1 } })} />
                : <p className="text-xs text-slate-400">This built-in wallpaper is drawn to fit any screen, so there's nothing to move.</p>}
            </SubRow>
          ) : (
          <SubRow label="Choose a fit for your desktop image"
            control={<Select<WallpaperFit> label="Picture fit" value={fit} onChange={setFit} options={[['fit', 'Fit'], ['fill', 'Fill']]} />}>
            {fit === 'fill' && currentUrl && (
              <CropPicker url={currentUrl} value={currentFocus}
                onChange={p => setFocus({ ...focus, [selectedId]: { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, zoom: p.zoom ?? 1 } })} />
            )}
          </SubRow>
          )}
        </SettingCard>
        <input ref={fileInput} type="file" accept="image/*" multiple className="hidden" onChange={e => upload(e.target.files)} />

        {/* theme colour: just the colours, under the title */}
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.04] px-4 py-3.5">
          <div className="mb-3 flex items-center gap-4">
            <Palette className="h-5 w-5 shrink-0 text-slate-300" />
            <p className="text-sm text-white">Theme color</p>
          </div>
          <div className={cn('flex flex-wrap gap-2', !phone && 'pl-9')}>
            {THEMES.map(t => {
              const on = themeNow.id === t.id
              return (
                <button key={t.id} type="button" aria-pressed={on} title={t.name} onClick={() => { setTheme(t.id); applyTheme(t.id) }}
                  className={cn('flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm transition-colors', on ? 'border-purple-400 bg-white/[0.06] text-white' : 'border-white/10 text-slate-300 hover:border-white/30')}>
                  <span className="grid h-6 w-6 place-items-center rounded-full" style={{ background: `linear-gradient(135deg, ${t.main[500]}, ${t.second[400]})` }}>
                    {on && <Check className="h-3.5 w-3.5 text-white drop-shadow" />}
                  </span>
                  {t.name}
                </button>
              )
            })}
          </div>
        </div>

        {/* desktop icons: shown or hidden first; the size only matters while they're shown (app and widget icons) */}
        {!phone && <>
        <div className="overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.04]">
          <div className="flex items-center gap-4 px-4 py-3.5">
            <LayoutGrid className="h-5 w-5 shrink-0 text-slate-300" />
            <div className="min-w-0 flex-1">
              <p className="text-sm text-white">Desktop icons</p>
              <p className="text-xs text-slate-400">App and widget icons. Pinned widgets stay when they're hidden.</p>
            </div>
            <Switch label="Show desktop icons" on={showIcons} onChange={setShowIcons} />
          </div>
          {showIcons && (
            <div className="border-t border-white/[0.06]">
              <SubRow label="Icon size"
                control={<Select<IconSize> label="Icon size" value={iconSize} onChange={setIconSize} options={[['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']]} />} />
            </div>
          )}
        </div>
        </>}
        <SettingCard icon={Monitor} title="Open when RollerToolkit opens" desc="The app that opens with the site."
          control={<Select<string> label="App to open at start" value={startApp} onChange={setStartApp} options={START_OPTIONS} />} />
        <SettingCard icon={LayoutGrid} title="Layout" desc="Automatic follows your device: touch screens get the tablet layout, a mouse or trackpad the desktop. Pick one to keep it."
          control={<Select<LayoutPref> label="Layout" value={layoutPref} onChange={setLayoutPref} options={[['auto', 'Automatic'], ['desktop', 'Desktop'], ['tablet', 'Tablet']]} />} />
      </div>
    </div>
  )
}

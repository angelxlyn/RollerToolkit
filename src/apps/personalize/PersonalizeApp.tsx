import { useEffect, useRef, useState, type ReactNode, type PointerEvent as RPointerEvent } from 'react'
import { Check, ImagePlus, Trash2, AlertTriangle, Move, ZoomIn, ZoomOut } from 'lucide-react'
import { cn } from '../../lib/utils'
import { WALLPAPERS, DEFAULT_WALLPAPER_ID } from '../../desktop/assets'
import { PREF_WALLPAPER, PREF_WALLPAPER_FIT, PREF_WALLPAPER_POS, usePref, type WallpaperFit, type FocusPoint, focusStyle } from '../../desktop/prefs'
import { PurpleNight } from '../../desktop/Wallpaper'
import { addUserWallpapers, deleteUserWallpaper, useUserWallpapers, MAX_UPLOAD_MB } from '../../desktop/userWallpapers'
import { TASKBAR_H } from '../../desktop/windowStore'
import { THEMES, DEFAULT_THEME, PREF_THEME, applyTheme, themeById } from '../../theme/theme'

/** Colour theme: a row of swatches; picking one recolours the whole site right away (kept in this browser). */
function ThemePicker() {
  const [theme, setTheme] = usePref<string>(PREF_THEME, DEFAULT_THEME)
  const current = themeById(theme).id
  return (
    <section className="space-y-2.5">
      <div className="flex items-baseline gap-2">
        <h2 className="font-display font-bold text-lg text-white">Theme</h2>
        <span className="text-[11px] text-slate-500">colours for the whole site, saved in this browser</span>
      </div>
      <div className="flex flex-wrap gap-2.5">
        {THEMES.map(t => {
          const on = current === t.id
          return (
            <button
              key={t.id} type="button" aria-pressed={on} title={t.name}
              onClick={() => { setTheme(t.id); applyTheme(t.id) }}
              className={cn('flex items-center gap-2 rounded-xl border-2 px-2.5 py-2 text-sm transition-colors', on ? 'border-fuchsia-400 text-white' : 'border-slate-700 text-slate-300 hover:border-slate-500')}
            >
              <span className="relative grid h-7 w-7 place-items-center rounded-full" style={{ background: `linear-gradient(135deg, ${t.main[500]}, ${t.second[400]})` }}>
                {on && <Check className="h-4 w-4 text-white drop-shadow" />}
              </span>
              {t.name}
            </button>
          )
        })}
      </div>
    </section>
  )
}

function Tile({ name, selected, onPick, onDelete, children }: {
  name: string; selected: boolean; onPick: () => void; onDelete?: () => void; children: ReactNode
}) {
  return (
    <div className="group relative">
      <button
        type="button" onClick={onPick} aria-pressed={selected} title={name}
        className={cn(
          'w-full text-left rounded-xl overflow-hidden border-2 transition-all',
          selected ? 'border-fuchsia-400 shadow-[0_0_18px_rgb(var(--c-fuchsia-400)/0.35)]' : 'border-slate-700 hover:border-purple-400',
        )}
      >
        <div className="relative aspect-video bg-slate-900">
          {children}
          {selected && <span className="absolute top-1.5 right-1.5 h-6 w-6 rounded-full bg-fuchsia-500 flex items-center justify-center"><Check className="h-4 w-4 text-white" /></span>}
        </div>
        <p className="px-2.5 py-1.5 text-xs text-slate-200 truncate bg-tint-1a1328">{name}</p>
      </button>
      {onDelete && (
        <button
          type="button" onClick={onDelete} aria-label={`Delete ${name}`} title="Delete"
          className="absolute top-1.5 left-1.5 h-7 w-7 rounded-full bg-black/60 border border-white/20 text-slate-200 hover:bg-red-500 hover:text-white flex items-center justify-center opacity-100 sm:opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
}

/**
 * Fill screen crops the picture to the screen's shape; this lets you choose which part shows.
 * A screen-shaped frame shows exactly what the desktop will show: drag the picture inside it, and
 * zoom in or out with the slider or the mouse wheel.
 */
const MAX_ZOOM = 4
function CropPicker({ url, value, onChange }: { url: string; value: FocusPoint; onChange: (p: FocusPoint) => void }) {
  const frame = useRef<HTMLDivElement>(null)
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null)
  const drag = useRef<{ sx: number; sy: number; start: FocusPoint } | null>(null)
  useEffect(() => {
    setNatural(null)
    const img = new Image()
    img.onload = () => setNatural({ w: img.naturalWidth, h: img.naturalHeight })
    img.src = url
  }, [url])
  const ratio = window.innerWidth / Math.max(1, window.innerHeight)   // the screen's shape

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
        {/* where the taskbar will be */}
        <div className="absolute inset-x-0 bottom-0 bg-black/40 border-t border-white/20" style={{ height: `${(TASKBAR_H / window.innerHeight) * 100}%` }} />
        <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-md bg-black/55 px-1.5 py-0.5 text-[11px] text-white"><Move className="h-3 w-3" />Drag to move · scroll to zoom</span>
      </div>
      <div className="flex w-full max-w-md items-center gap-2">
        <button type="button" onClick={() => setZoom(zoom / 1.25)} disabled={zoom <= 1} title="Zoom out" className="p-1 rounded text-slate-300 hover:text-white disabled:opacity-30"><ZoomOut className="h-4 w-4" /></button>
        <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={zoom} onChange={e => setZoom(Number(e.target.value))} aria-label="Zoom" className="flex-1 accent-fuchsia-500" />
        <button type="button" onClick={() => setZoom(zoom * 1.25)} disabled={zoom >= MAX_ZOOM} title="Zoom in" className="p-1 rounded text-slate-300 hover:text-white disabled:opacity-30"><ZoomIn className="h-4 w-4" /></button>
        <span className="w-10 text-right text-xs text-slate-300 tabular-nums">{zoom.toFixed(1)}×</span>
      </div>
      <p className="text-[11px] text-slate-400">This frame is your screen's shape. The dark strip is the taskbar.</p>
    </div>
  )
}

export default function PersonalizeApp() {
  const [current, setCurrent] = usePref(PREF_WALLPAPER, DEFAULT_WALLPAPER_ID)
  const [fit, setFit] = usePref<WallpaperFit>(PREF_WALLPAPER_FIT, 'fit')
  const user = useUserWallpapers()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const [focus, setFocus] = usePref<Record<string, FocusPoint>>(PREF_WALLPAPER_POS, {})

  const known = WALLPAPERS.some(w => w.id === current) || user.list.some(w => w.id === current)
  const selectedId = known || !user.ready ? current : DEFAULT_WALLPAPER_ID
  // the picture on the desktop now (the built-in drawn one has none to crop)
  const currentUrl = user.list.find(w => w.id === selectedId)?.url ?? WALLPAPERS.find(w => w.id === selectedId)?.url ?? null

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

  return (
    <div className="space-y-6">
      <ThemePicker />
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-slate-400">Picture size:</span>
        {([['fit', 'Fit (whole picture)'], ['fill', 'Fill screen (choose the part)']] as const).map(([v, label]) => (
          <button
            key={v} type="button" onClick={() => setFit(v)} aria-pressed={fit === v}
            className={cn('rounded-lg px-2.5 py-1.5 border transition-colors', fit === v ? 'bg-purple-500 border-purple-400 text-white' : 'border-slate-700 text-slate-300 hover:border-purple-400')}
          >{label}</button>
        ))}
      </div>
      {fit === 'fill' && currentUrl && (
        <CropPicker url={currentUrl} value={focus[selectedId] ?? { x: 50, y: 50 }}
          onChange={p => setFocus({ ...focus, [selectedId]: { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, zoom: p.zoom ?? 1 } })} />
      )}

      <section className="space-y-2.5">
        <div className="flex items-baseline gap-2">
          <h2 className="font-display font-bold text-lg text-white">Your wallpapers</h2>
          <span className="text-[11px] text-slate-500">saved in this browser only</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          <button
            type="button" onClick={() => fileInput.current?.click()} disabled={busy}
            className="self-start aspect-video rounded-xl border-2 border-dashed border-slate-600 text-slate-400 hover:border-fuchsia-400 hover:text-fuchsia-200 disabled:opacity-60 flex flex-col items-center justify-center gap-1.5 text-xs transition-colors"
          >
            {busy
              ? <span className="h-6 w-6 rounded-full border-2 border-fuchsia-300/30 border-t-fuchsia-300 animate-spin" />
              : <ImagePlus className="h-6 w-6" />}
            {busy ? 'Adding…' : 'Upload wallpaper'}
          </button>
          {user.list.map(w => (
            <Tile key={w.id} name={w.name} selected={selectedId === w.id} onPick={() => setCurrent(w.id)} onDelete={() => remove(w.id)}>
              <img src={w.url} alt="" className="h-full w-full object-cover" />
            </Tile>
          ))}
        </div>
        <input
          ref={fileInput} type="file" accept="image/*" multiple className="hidden"
          onChange={e => upload(e.target.files)}
        />
        {error
          ? <p className="flex items-start gap-1.5 text-xs text-amber-300"><AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />{error}</p>
          : <p className="text-[11px] text-slate-500">PNG, JPG or WebP up to {MAX_UPLOAD_MB} MB. Large pictures are resized to fit 2560×1600.</p>}
      </section>

      <section className="space-y-2.5">
        <h2 className="font-display font-bold text-lg text-white">Included</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {WALLPAPERS.map(w => (
            <Tile key={w.id} name={w.name} selected={selectedId === w.id} onPick={() => setCurrent(w.id)}>
              {w.thumb ? <img src={w.thumb} alt="" className="h-full w-full object-cover" loading="lazy" /> : <PurpleNight />}
            </Tile>
          ))}
        </div>
      </section>
    </div>
  )
}

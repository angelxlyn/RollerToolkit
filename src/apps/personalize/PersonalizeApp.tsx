import { useRef, useState, type ReactNode } from 'react'
import { Check, ImagePlus, Trash2, AlertTriangle } from 'lucide-react'
import { cn } from '../../lib/utils'
import { WALLPAPERS, DEFAULT_WALLPAPER_ID } from '../../desktop/assets'
import { PREF_WALLPAPER, PREF_WALLPAPER_FIT, usePref, type WallpaperFit } from '../../desktop/prefs'
import { PurpleNight } from '../../desktop/Wallpaper'
import { addUserWallpapers, deleteUserWallpaper, useUserWallpapers, MAX_UPLOAD_MB } from '../../desktop/userWallpapers'

function Tile({ name, selected, onPick, onDelete, children }: {
  name: string; selected: boolean; onPick: () => void; onDelete?: () => void; children: ReactNode
}) {
  return (
    <div className="group relative">
      <button
        type="button" onClick={onPick} aria-pressed={selected} title={name}
        className={cn(
          'w-full text-left rounded-xl overflow-hidden border-2 transition-all',
          selected ? 'border-fuchsia-400 shadow-[0_0_18px_rgba(232,121,249,0.35)]' : 'border-slate-700 hover:border-purple-400',
        )}
      >
        <div className="relative aspect-video bg-slate-900">
          {children}
          {selected && <span className="absolute top-1.5 right-1.5 h-6 w-6 rounded-full bg-fuchsia-500 flex items-center justify-center"><Check className="h-4 w-4 text-white" /></span>}
        </div>
        <p className="px-2.5 py-1.5 text-xs text-slate-200 truncate bg-[#1a1328]">{name}</p>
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

export default function PersonalizeApp() {
  const [current, setCurrent] = usePref(PREF_WALLPAPER, DEFAULT_WALLPAPER_ID)
  const [fit, setFit] = usePref<WallpaperFit>(PREF_WALLPAPER_FIT, 'fit')
  const user = useUserWallpapers()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const known = WALLPAPERS.some(w => w.id === current) || user.list.some(w => w.id === current)
  const selectedId = known || !user.ready ? current : DEFAULT_WALLPAPER_ID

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
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-slate-400">Picture size:</span>
        {([['fit', 'Fit (whole picture)'], ['fill', 'Fill screen (crops edges)']] as const).map(([v, label]) => (
          <button
            key={v} type="button" onClick={() => setFit(v)} aria-pressed={fit === v}
            className={cn('rounded-lg px-2.5 py-1.5 border transition-colors', fit === v ? 'bg-purple-500 border-purple-400 text-white' : 'border-slate-700 text-slate-300 hover:border-purple-400')}
          >{label}</button>
        ))}
      </div>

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

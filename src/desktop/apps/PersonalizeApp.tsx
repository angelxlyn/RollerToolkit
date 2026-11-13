import { Check, ImagePlus } from 'lucide-react'
import { cn } from '../../lib/utils'
import { WALLPAPERS, DEFAULT_WALLPAPER_ID } from '../assets'
import { PREF_WALLPAPER, PREF_WALLPAPER_FIT, usePref, type WallpaperFit } from '../prefs'
import { PurpleNight } from '../Wallpaper'

export default function PersonalizeApp() {
  const [current, setCurrent] = usePref(PREF_WALLPAPER, DEFAULT_WALLPAPER_ID)
  const [fit, setFit] = usePref<WallpaperFit>(PREF_WALLPAPER_FIT, 'fit')
  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-display font-bold text-xl text-white">Wallpaper</h2>
        <p className="text-xs text-slate-400">Pick a background. Your windows and icons stay as they are.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-slate-400">Picture size:</span>
        {([['fit', 'Fit (whole picture)'], ['fill', 'Fill screen (crops edges)']] as const).map(([v, label]) => (
          <button
            key={v} type="button" onClick={() => setFit(v)} aria-pressed={fit === v}
            className={cn('rounded-lg px-2.5 py-1.5 border transition-colors', fit === v ? 'bg-purple-500 border-purple-400 text-white' : 'border-slate-700 text-slate-300 hover:border-purple-400')}
          >{label}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {WALLPAPERS.map(w => {
          const on = (WALLPAPERS.some(x => x.id === current) ? current : DEFAULT_WALLPAPER_ID) === w.id
          return (
            <button
              key={w.id} type="button" onClick={() => setCurrent(w.id)} aria-pressed={on}
              className={cn(
                'group text-left rounded-xl overflow-hidden border-2 transition-all',
                on ? 'border-fuchsia-400 shadow-[0_0_18px_rgba(232,121,249,0.35)]' : 'border-slate-700 hover:border-purple-400',
              )}
            >
              <div className="relative aspect-video bg-slate-900">
                {w.url ? <img src={w.url} alt="" className="h-full w-full object-cover" loading="lazy" /> : <PurpleNight />}
                {on && <span className="absolute top-1.5 right-1.5 h-6 w-6 rounded-full bg-fuchsia-500 flex items-center justify-center"><Check className="h-4 w-4 text-white" /></span>}
              </div>
              <p className="px-2.5 py-1.5 text-xs text-slate-200 truncate bg-[#1a1328]">{w.name}</p>
            </button>
          )
        })}
      </div>
      {WALLPAPERS.length === 1 && (
        <p className="flex items-start gap-2 text-xs text-slate-500">
          <ImagePlus className="h-4 w-4 shrink-0" />
          More wallpapers appear here once their pictures are added to the site.
        </p>
      )}
    </div>
  )
}

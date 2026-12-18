import { useState, type ReactNode } from 'react'
import { Plus, RefreshCw, ChevronDown, ChevronUp } from 'lucide-react'

/** One item in an import preview: a picture, a name and a few short facts (or, for a changed item, what changes). */
export interface PreviewItem {
  key: string
  title: string
  image?: string
  /** pixelated pictures (miners, racks) */
  pixel?: boolean
  lines: ReactNode[]
}

const SHOW = 24

function Group({ label, icon, tone, items }: { label: string; icon: ReactNode; tone: string; items: PreviewItem[] }) {
  const [all, setAll] = useState(false)
  if (items.length === 0) return null
  const shown = all ? items : items.slice(0, SHOW)
  return (
    <div className="space-y-2">
      <p className={`flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider ${tone}`}>{icon}{label} <span className="text-slate-500 font-normal">({items.length})</span></p>
      <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))' }}>
        {shown.map(it => (
          <div key={it.key} className="flex gap-2.5 rounded-xl border border-slate-700/60 bg-tint-0f0b17/70 p-2">
            {it.image && (
              <img src={it.image} alt="" loading="lazy" className="h-12 w-12 shrink-0 object-contain"
                style={it.pixel ? { imageRendering: 'pixelated' } : undefined}
                onError={e => { (e.target as HTMLImageElement).style.visibility = 'hidden' }} />
            )}
            <div className="min-w-0 text-xs">
              <p className="font-semibold text-white truncate" title={it.title}>{it.title}</p>
              {it.lines.map((l, i) => <div key={i} className="text-slate-400 leading-snug">{l}</div>)}
            </div>
          </div>
        ))}
      </div>
      {items.length > SHOW && (
        <button type="button" onClick={() => setAll(a => !a)} className="flex items-center gap-1 text-xs text-purple-300 hover:text-purple-200">
          {all ? <><ChevronUp className="h-3.5 w-3.5" />Show fewer</> : <><ChevronDown className="h-3.5 w-3.5" />Show all {items.length}</>}
        </button>
      )}
    </div>
  )
}

/**
 * What an import will do, before it's done: the new items in full, the existing ones that will change
 * (with what changes), and how many are already up to date.
 */
export function ImportPreview({ added, changed, unchanged, noun }: { added: PreviewItem[]; changed: PreviewItem[]; unchanged: number; noun: string }) {
  if (added.length === 0 && changed.length === 0) {
    return <p className="mt-3 text-xs text-slate-400">Nothing new: all {unchanged} {noun} in this paste are already up to date.</p>
  }
  return (
    <div className="mt-4 space-y-4 rounded-xl border border-purple-500/25 bg-purple-500/5 p-3">
      <p className="text-xs text-slate-300">
        Preview: <b className="text-green-300">{added.length} new</b> · <b className="text-sky-300">{changed.length} changed</b>
        {unchanged > 0 && <> · <span className="text-slate-400">{unchanged} already up to date</span></>}. Nothing is saved until you press the button below.
      </p>
      <Group label="New" icon={<Plus className="h-3.5 w-3.5" />} tone="text-green-300" items={added} />
      <Group label="Changed" icon={<RefreshCw className="h-3.5 w-3.5" />} tone="text-sky-300" items={changed} />
    </div>
  )
}

/** "old → new" for a changed field */
export const diff = (label: string, from: ReactNode, to: ReactNode) => (
  <span>{label}: <span className="text-slate-500 line-through">{from || '—'}</span> → <span className="text-sky-200">{to || '—'}</span></span>
)

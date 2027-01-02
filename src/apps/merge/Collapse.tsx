import { ChevronDown } from 'lucide-react'

/**
 * Sections of the Merges tabs' left card (prices, owned) that fold away: the heading opens and closes them, and while
 * closed it says what's inside ("3 set") or what's missing (in amber). Open by default; each one remembers being closed.
 */
/** a section heading: chevron, title, (closed) its summary or warning; the buttons on the right open it first */
export function SectionHead({ title, closed, onToggle, summary, warn, action }: {
  title: string; closed: boolean; onToggle: () => void
  summary?: string; warn?: string | null; action?: React.ReactNode
}) {
  return (
    <div className="flex items-center gap-2">
      <button type="button" onClick={onToggle} aria-expanded={!closed} title={closed ? `Show ${title.toLowerCase()}` : `Hide ${title.toLowerCase()}`}
        className="group flex min-w-0 items-center gap-1.5 text-left">
        <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-slate-500 transition group-hover:text-slate-300 ${closed ? '-rotate-90' : ''}`} />
        <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400 group-hover:text-slate-200">{title}</span>
        {closed && (warn
          ? <span className="truncate text-[11px] text-amber-300/90">· {warn}</span>
          : summary && <span className="truncate text-[11px] text-slate-500">· {summary}</span>)}
      </button>
      {action && <span className="ml-auto flex items-center gap-1" onClickCapture={() => { if (closed) onToggle() }}>{action}</span>}
    </div>
  )
}

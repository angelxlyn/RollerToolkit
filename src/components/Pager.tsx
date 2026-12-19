import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

/**
 * Page numbers (the Miner Collection's): ‹ 1 … 4 5 6 … 20 ›, the "…" takes a typed page number.
 * Pages are counted from 1.
 */
/** `first`..`last` are the pages currently on screen (more than one after "Load more") */
export function Pager({ first, last, pages, onPage }: { first: number; last: number; pages: number; onPage: (p: number) => void }) {
  const nums: (number | '…')[] = []
  for (let p = 1; p <= pages; p++) {
    if (p === 1 || p === pages || (p >= first - 1 && p <= last + 1)) nums.push(p)
    else if (nums[nums.length - 1] !== '…') nums.push('…')
  }
  const btn = 'h-8 min-w-8 px-2 rounded-lg text-xs border transition disabled:opacity-40 disabled:cursor-not-allowed'
  return (
    <div className="flex flex-wrap items-center justify-center gap-1.5">
      <button type="button" disabled={first === 1} onClick={() => onPage(first - 1)} className={`${btn} border-slate-700 text-slate-300 hover:text-white`} title="Previous page"><ChevronLeft className="h-4 w-4" /></button>
      {nums.map((n, i) => n === '…'
        ? <PageJump key={`e${i}`} pages={pages} onPage={onPage} />
        : <button key={n} type="button" onClick={() => onPage(n)}
          className={`${btn} ${n >= first && n <= last ? 'bg-purple-500/20 border-purple-500/50 text-white' : 'border-slate-700 text-slate-400 hover:text-white'}`}>{n}</button>)}
      <button type="button" disabled={last >= pages} onClick={() => onPage(last + 1)} className={`${btn} border-slate-700 text-slate-300 hover:text-white`} title="Next page"><ChevronRight className="h-4 w-4" /></button>
    </div>
  )
}

/** the "…" between page numbers: type a page number and press Enter to jump there */
function PageJump({ pages, onPage }: { pages: number; onPage: (p: number) => void }) {
  const [v, setV] = useState('')
  const go = () => { const n = parseInt(v, 10); if (n >= 1 && n <= pages) onPage(n); setV('') }
  return (
    <input value={v} onChange={e => setV(e.target.value.replace(/\D/g, ''))} onKeyDown={e => { if (e.key === 'Enter') go() }} onBlur={go}
      placeholder="…" title={`Type a page (1–${pages}) and press Enter`} inputMode="numeric"
      className="h-8 w-10 rounded-lg bg-transparent border border-transparent hover:border-slate-700 focus:border-purple-500 text-center text-xs text-white placeholder:text-slate-500 focus:outline-none" />
  )
}

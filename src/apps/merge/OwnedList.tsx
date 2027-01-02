import { useEffect, useRef, useState } from 'react'
import { Check, Clipboard, Plus, X } from 'lucide-react'
import { SectionHead } from './Collapse'
import { useClosed } from './useClosed'

/**
 * "Owned" list for the Merge tabs: only what you've added is listed. "+" opens a small form
 * (pick the item by its picture, type how many); click a row to change it, × to remove it.
 */
export interface OwnedItem {
  id: string; pic: (size: number) => React.ReactNode; label: string
  /** a picture that fills its own slot (positioned inside it), used instead of pic: miners, drawn big */
  slot?: (where: 'row' | 'tile') => React.ReactNode
}

export function OwnedList({ title, fold, items, values, onSet, action, note, paste }: {
  title: string
  fold: string                             // its key for remembering it's folded away
  items: OwnedItem[]                       // what can be owned here
  values: Record<string, number>
  onSet: (id: string, n: number) => void
  action?: React.ReactNode                 // extra header button (e.g. paste prices)
  note?: React.ReactNode
  /** a paste box (clipboard button): `apply` reads the text and returns a short message */
  paste?: { placeholder: string; apply: (text: string) => string }
}) {
  const [pasteOpen, setPasteOpen] = useState(false)
  const [pasteText, setPasteText] = useState('')
  const [pasteMsg, setPasteMsg] = useState<string | null>(null)
  useEffect(() => { if (!pasteMsg) return; const t = setTimeout(() => setPasteMsg(null), 5000); return () => clearTimeout(t) }, [pasteMsg])
  const [open, setOpen] = useState(false)
  const [pick, setPick] = useState('')
  const [val, setVal] = useState('')
  const owned = items.filter(i => (values[i.id] ?? 0) > 0)
  const [closed, toggleClosed] = useClosed(fold)

  const edit = (id: string) => { setPick(id); setVal(values[id] ? String(values[id]) : ''); setOpen(true) }
  const add = () => edit(items.find(i => !values[i.id])?.id ?? items[0]?.id ?? '')
  const save = () => {
    const n = Math.max(0, Math.floor(Number(val) || 0))
    if (!pick) return
    onSet(pick, n); setOpen(false); setVal('')
  }

  return (
    <div className="space-y-1.5">
      <SectionHead title={title} closed={closed} onToggle={toggleClosed} summary={owned.length ? `${owned.length} set` : undefined}
        action={<>
          {action}
          {paste && (
            <button type="button" onClick={() => setPasteOpen(o => !o)} title={`Paste ${title.toLowerCase()} from RollerCoin`}
              className={`p-1 transition ${pasteOpen ? 'text-purple-300' : 'text-slate-400 hover:text-white'}`}>
              <Clipboard className="h-4 w-4" />
            </button>
          )}
          {items.length > 0 && (
            <button type="button" onClick={() => (open ? setOpen(false) : add())} title={open ? 'Close' : `Add to ${title.toLowerCase()}`}
              className={`p-1 transition ${open ? 'text-purple-300' : 'text-slate-400 hover:text-white'}`}>
              {open ? <X className="h-3.5 w-3.5" /> : <Plus className="h-4 w-4" />}
            </button>
          )}
        </>} />
      {!closed && <>

      {paste && pasteOpen && (
        <div className="space-y-1.5">
          <textarea value={pasteText} onChange={e => setPasteText(e.target.value)} rows={4} placeholder={paste.placeholder}
            className="w-full resize-y rounded-lg border border-slate-700 bg-tint-0f0b17 p-2 text-xs font-mono text-slate-200 focus:outline-none focus:border-purple-500 placeholder:text-slate-600" />
          <button type="button" disabled={!pasteText.trim()}
            onClick={() => { const msg = paste.apply(pasteText); setPasteMsg(msg); if (!/^no /i.test(msg)) { setPasteText(''); setPasteOpen(false) } }}
            className="h-8 rounded-lg bg-purple-600 px-3 text-xs font-semibold text-white hover:bg-purple-500 disabled:opacity-40">Read quantities</button>
        </div>
      )}
      {pasteMsg && <p className={`text-[11px] ${/^no /i.test(pasteMsg) ? 'text-amber-300' : 'text-emerald-400'}`}>{pasteMsg}</p>}

      {open && (
        <div className="space-y-2 rounded-xl border border-purple-500/30 bg-purple-500/5 p-2.5">
          <div className="flex flex-wrap gap-1.5">
            {items.map(i => (
              <button key={i.id} type="button" onClick={() => edit(i.id)} title={i.label} aria-pressed={pick === i.id}
                className={`relative grid h-11 w-11 place-items-center rounded-lg border transition ${i.slot ? 'overflow-hidden' : ''} ${pick === i.id ? 'border-purple-400/70 bg-purple-500/20' : 'border-slate-800 hover:border-slate-600'}`}>
                {i.slot ? i.slot('tile') : i.pic(30)}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <input type="number" min={0} value={val} onChange={e => setVal(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') save() }} placeholder="Quantity" autoFocus
              className="h-9 flex-1 rounded-lg border border-slate-700 bg-tint-0f0b17 px-2.5 text-right text-sm text-white tabular-nums placeholder:text-slate-600 focus:border-purple-500 focus:outline-none" />
            <button type="button" onClick={save} disabled={!pick || val === ''} title="Save"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-purple-600 text-white hover:bg-purple-500 disabled:opacity-40">
              <Check className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {owned.map(i => (
        <div key={i.id} className={`flex items-center ${i.slot ? 'gap-2' : 'gap-3'}`} title={i.label}>
          {/* a miner drawn big: in a slot as wide as the price rows', so the boxes line up (parts stay as they were) */}
          {i.slot ? <span className="relative h-9 w-10 shrink-0">{i.slot('row')}</span> : i.pic(32)}
          {/* a normal number box: type or use the arrows; × removes the row */}
          <CountInput value={values[i.id]} onChange={n => onSet(i.id, n)} />
          <button type="button" onClick={() => onSet(i.id, 0)} title="Remove" className="p-1 text-slate-500 hover:text-red-400"><X className="h-3.5 w-3.5" /></button>
        </div>
      ))}
      {!owned.length && !open && items.length > 0 && <p className="text-[11px] text-slate-500">Nothing yet: press + to add.</p>}
      {note}
      </>}
    </div>
  )
}

/** the count box of a listed item: you can clear it while typing; an empty or 0 box goes back to the count when you leave it */
function CountInput({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const [txt, setTxt] = useState(String(value))
  useEffect(() => { if (document.activeElement !== ref.current) setTxt(String(value)) }, [value])
  return (
    <input ref={ref} type="number" min={1} value={txt}
      onChange={e => { setTxt(e.target.value); const n = Math.floor(Number(e.target.value) || 0); if (n > 0) onChange(n) }}
      onBlur={() => setTxt(String(value))}
      className="h-9 flex-1 rounded-lg border border-slate-700 bg-tint-0f0b17 px-2.5 text-right text-sm text-white tabular-nums placeholder:text-slate-600 focus:border-purple-500 focus:outline-none" />
  )
}

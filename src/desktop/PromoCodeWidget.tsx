import { useEffect, useRef, useState } from 'react'
import { ArrowRight, X, History, Trash2 } from 'lucide-react'
import promoIcon from '../assets/desktop-icons/promocode.png'
import { TASKBAR_H } from './windowStore'

const PROMO_URL = 'https://rollercoin.com/sign-in?promocode='
const LS_POS = 'roller_toolkit_promo_pos'
const LS_HISTORY = 'roller_toolkit_promo_history'
const ICON = 56          // icon picture size (px), like the desktop icons
const BTN_W = 92         // whole icon + label (px), same as a desktop icon cell
const BTN_H = 92
const PANEL_W = 256      // open box width (px)
const MAX_HISTORY = 5

type Pos = { x: number; y: number }
const read = <T,>(key: string, fallback: T): T => { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) as T : fallback } catch { return fallback } }
const write = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* ignore */ } }
const keepOnScreen = (p: Pos): Pos => ({
  x: Math.min(Math.max(8, p.x), window.innerWidth - BTN_W - 8),
  y: Math.min(Math.max(8, p.y), window.innerHeight - TASKBAR_H - BTN_H - 8),
})

/**
 * Desktop widget: the promo code icon. Drag it anywhere (the spot is remembered); click it to type
 * a RollerCoin promo code, press Enter, and RollerCoin opens in a new tab with the code filled in.
 */
export function PromoCodeWidget() {
  const [pos, setPos] = useState<Pos>(() => keepOnScreen(read<Pos>(LS_POS, { x: window.innerWidth - 16 - 256 - 12 - BTN_W, y: 16 }) /* left of the bonus quest card */))
  const [open, setOpen] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [code, setCode] = useState('')
  const [history, setHistory] = useState<string[]>(() => read<string[]>(LS_HISTORY, []))
  const panelRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ dx: number; dy: number; sx: number; sy: number; moved: boolean } | null>(null)
  const clean = code.trim()

  // keep it visible when the window is resized
  useEffect(() => {
    const onResize = () => setPos(p => keepOnScreen(p))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // close on Escape, or on a click elsewhere when nothing is typed
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => { if (!panelRef.current?.contains(e.target as Node) && !code.trim()) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('pointerdown', onDown); window.removeEventListener('keydown', onKey) }
  }, [open, code])

  const openCode = (value: string) => {
    const v = value.trim()
    if (!v) return
    window.open(PROMO_URL + encodeURIComponent(v), '_blank', 'noopener,noreferrer')
    const next = [v, ...history.filter(h => h.toLowerCase() !== v.toLowerCase())].slice(0, MAX_HISTORY)
    setHistory(next); write(LS_HISTORY, next)
    setCode(''); setShowHistory(false); setOpen(false)
  }

  // drag vs click: moving more than 4px is a drag
  const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y, sx: e.clientX, sy: e.clientY, moved: false }
  }
  const onPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = drag.current
    if (!d) return
    if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4) return
    d.moved = true
    setPos(keepOnScreen({ x: e.clientX - d.dx, y: e.clientY - d.dy }))
  }
  const onPointerUp = () => {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (d.moved) { setPos(p => { write(LS_POS, p); return p }) }
    else setOpen(o => !o)
  }

  // open box: below the icon, or above it near the bottom; never off the side
  const panelLeft = Math.min(Math.max(8, pos.x + BTN_W - PANEL_W), window.innerWidth - PANEL_W - 8)
  const below = pos.y + BTN_H + 220 < window.innerHeight - TASKBAR_H
  const panelStyle = below ? { left: panelLeft, top: pos.y + BTN_H + 6 } : { left: panelLeft, bottom: window.innerHeight - pos.y + 6 }

  return (
    <>
      <button
        type="button" data-desktop-widget
        title="Promo code (drag to move)" aria-label="Enter a RollerCoin promo code"
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(o => !o) } }}
        style={{ left: pos.x, top: pos.y, width: BTN_W }}
        className="absolute z-10 flex flex-col items-center gap-1 rounded-lg px-1 pt-1.5 pb-1 touch-none select-none cursor-grab active:cursor-grabbing hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-300 transition-colors"
      >
        <img src={promoIcon} alt="" draggable={false} style={{ width: ICON, height: ICON }} className="object-contain drop-shadow-[0_3px_6px_rgba(0,0,0,0.5)]" />
        {/* label, same style as the desktop icons */}
        <span className="text-[12px] leading-tight font-semibold text-white text-center [text-shadow:0_1px_2px_rgba(0,0,0,0.9),0_0_6px_rgba(0,0,0,0.6)]">
          Promo Code
        </span>
      </button>

      {open && (
        <div
          ref={panelRef} data-desktop-widget style={{ ...panelStyle, width: PANEL_W }}
          className="absolute z-10 rounded-2xl border border-fuchsia-400/40 bg-[#1b1033]/95 backdrop-blur-md p-3 shadow-[0_8px_30px_rgba(0,0,0,0.45)] select-text"
        >
          <div className="flex items-center gap-2 mb-2">
            <img src={promoIcon} alt="" className="h-4 w-4 object-contain" />
            <p className="text-xs font-semibold uppercase tracking-wider text-fuchsia-200">Promo code</p>
            <button
              type="button" onClick={() => setShowHistory(h => !h)} disabled={history.length === 0}
              title={history.length ? 'Recent codes' : 'No recent codes yet'} aria-pressed={showHistory}
              className={`ml-auto p-0.5 rounded disabled:opacity-30 ${showHistory ? 'text-fuchsia-200' : 'text-slate-400 hover:text-white'}`}
            >
              <History className="h-3.5 w-3.5" />
            </button>
            <button type="button" onClick={() => setOpen(false)} title="Close" className="p-0.5 rounded text-slate-400 hover:text-white">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <form onSubmit={e => { e.preventDefault(); openCode(code) }} className="flex gap-1.5">
            <input
              autoFocus
              value={code}
              onChange={e => setCode(e.target.value)}
              placeholder="Enter code"
              aria-label="RollerCoin promo code"
              spellCheck={false}
              autoComplete="off"
              // explicit colours so no browser or global style can turn it white-on-white
              style={{ backgroundColor: '#120a24', color: '#ffffff', caretColor: '#f0abfc', colorScheme: 'dark' }}
              className="flex-1 min-w-0 border border-white/15 rounded-lg text-sm px-2.5 py-1.5 focus:outline-none focus:border-fuchsia-400 placeholder:text-slate-500"
            />
            <button
              type="submit" disabled={!clean} title="Open RollerCoin with this code"
              className="shrink-0 px-2 rounded-lg bg-fuchsia-500/80 hover:bg-fuchsia-500 disabled:opacity-40 text-white"
            >
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          {showHistory && history.length > 0 && (
            <div className="mt-2 border-t border-white/10 pt-2">
              <div className="flex items-center mb-1">
                <p className="text-[10px] uppercase tracking-wider text-slate-500">Recent</p>
                <button
                  type="button" onClick={() => { setHistory([]); write(LS_HISTORY, []); setShowHistory(false) }}
                  title="Clear recent codes" className="ml-auto p-0.5 rounded text-slate-500 hover:text-red-300"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
              <ul className="space-y-0.5">
                {history.map(h => (
                  <li key={h}>
                    <button
                      type="button" onClick={() => openCode(h)} title="Open RollerCoin with this code"
                      className="w-full flex items-center gap-2 rounded-md px-2 py-1 text-left text-sm font-mono text-slate-200 hover:bg-white/10"
                    >
                      <span className="truncate">{h}</span>
                      <ArrowRight className="ml-auto h-3 w-3 shrink-0 text-slate-500" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </>
  )
}

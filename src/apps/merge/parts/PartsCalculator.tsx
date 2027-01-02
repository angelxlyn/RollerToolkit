import { OwnedModePicker } from '../OwnedMode'
import { useOwnedMode } from '../useOwnedMode'
import { SectionHead } from '../Collapse'
import { useClosed } from '../useClosed'
import { useEffect, useMemo, useState, useCallback, type ReactNode } from 'react'
import { Clipboard, Minus, Plus, Sparkles, ShoppingCart, Check, Repeat2, Coins } from 'lucide-react'
import { RC, cn } from '../../../lib/utils'
import { PART_TYPES, RARITIES, PART_LABELS, RARITY_LABELS, FORGE_DISCOUNTS } from '../../../constants'
import type { PartType, PartRarity, PartPrices } from '../../../types'
import { partIdOf, partPlan, bestPartPlan, ownedWorth, parseBulkPaste, parseOwnedParts, usePartPrices, useInventory, useConverters, type PartPlan, type BestPlan, type ConvTable, two } from '../partsShared'
import { OwnedList } from '../OwnedList'
import { PriceInput } from '../PriceInput'

/**
 * Parts tab of Merge. Left: which part, the target (rarity and how many more you need), marketplace
 * prices and the parts you own (only the rarities up to the target). Right: the cheapest way to get them,
 * then a card that flips between how many parts each starting rarity takes and what that costs.
 */

type Target = Exclude<PartRarity, 'common'>
const TARGETS: Target[] = ['uncommon', 'rare', 'epic', 'legendary']
const LS_PART = 'roller_parts_part'
const LS_TARGET = 'roller_parts_target_rarity'
const LS_QTY = 'roller_parts_target_qty'
const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const save = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* ignore */ } }
// every decimal RLT has (6 places: RollerCoin counts in millionths), without float noise like 0.30000000000000004
const rlt = (x: number) => x.toLocaleString(undefined, { maximumFractionDigits: 6 })

/** the part's picture; its name only if the picture can't load */
/** a part's picture that opens its marketplace page on RollerCoin (commons aren't sold: just the picture) */
function MarketLink({ part, rarity, children }: { part: PartType; rarity: PartRarity; children: ReactNode }) {
  if (rarity === 'common') return <>{children}</>
  const name = `${RARITY_LABELS[rarity]} ${PART_LABELS[part]}`
  return (
    <a href={RC.partMarket(partIdOf(part, rarity))} target="_blank" rel="noopener noreferrer" title={`${name} on RollerCoin's marketplace`}
      className="inline-flex shrink-0 rounded transition hover:brightness-125">{children}</a>
  )
}

function PartIcon({ part, rarity, size = 24 }: { part: PartType; rarity: PartRarity; size?: number }) {
  const [failed, setFailed] = useState(false)
  const name = `${RARITY_LABELS[rarity]} ${PART_LABELS[part]}`
  if (failed) return <span className="shrink-0 text-[11px] font-semibold text-slate-300">{RARITY_LABELS[rarity]}</span>
  return <img src={RC.partImage(partIdOf(part, rarity))} alt={name} title={name} onError={() => setFailed(true)}
    style={{ width: size, height: size, imageRendering: 'pixelated' }} className="object-contain shrink-0" loading="lazy" />
}
const Rlt = ({ size = 16 }: { size?: number }) => <img src={RC.currencyIcon('rlt')} alt="RLT" style={{ width: size, height: size }} className="inline-block object-contain shrink-0" />

function Section({ title, action, children }: { title?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      {(title || action) && (
        <div className="flex items-center gap-2">
          {title && <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400">{title}</span>}
          {action && <span className="ml-auto">{action}</span>}
        </div>
      )}
      {children}
    </div>
  )
}

export default function PartsCalculator({ forgeLevel }: { forgeLevel: number }) {
  // two columns only when the window (not the screen) is wide enough for them
  const [wide, setWide] = useState(false)
  const measure = useCallback((el: HTMLDivElement | null) => {
    if (!el) return
    const ro = new ResizeObserver(() => setWide(el.clientWidth >= 820))
    ro.observe(el)
  }, [])
  const discount = FORGE_DISCOUNTS[forgeLevel] ?? 0
  const [prices, setPrices] = usePartPrices()
  const { inv, setHave, setMany } = useInventory()
  const convs = useConverters()   // RollerCoin's current recipes (admin paste), else the built-in ones
  const [part, setPartState] = useState<PartType>(() => (PART_TYPES.includes(read(LS_PART) as PartType) ? read(LS_PART) as PartType : 'fan'))
  const [target, setTargetState] = useState<Target>(() => (TARGETS.includes(read(LS_TARGET) as Target) ? read(LS_TARGET) as Target : 'legendary'))
  const [qty, setQtyState] = useState(() => Math.max(1, parseInt(read(LS_QTY) ?? '1', 10) || 1))
  const setPart = (p: PartType) => { setPartState(p); save(LS_PART, p) }
  const setTarget = (r: Target) => { setTargetState(r); save(LS_TARGET, r) }
  const setQty = (n: number) => { const q = Math.max(1, Math.floor(n) || 1); setQtyState(q); save(LS_QTY, String(q)) }
  const [pasteOpen, setPasteOpen] = useState(false)
  const [pasteText, setPasteText] = useState('')
  const [pasteMsg, setPasteMsg] = useState<string | null>(null)

  const upTo = RARITIES.slice(0, RARITIES.indexOf(target) + 1)                 // common … target
  const priced = upTo.filter(r => r !== 'common')                              // commons aren't sold
  const [pricesClosed, togglePrices] = useClosed('parts.prices')
  const ownable = upTo.slice(0, -1)                                            // the quantity is how many MORE you need,
  const [ownedMode, setOwnedMode] = useOwnedMode()
  const owned = useMemo(() => {                                                // so owned targets don't count; at market
    if (ownedMode === 'market') return {}                                      // price, as if you owned nothing
    const o = { ...inv }; delete o[partIdOf(part, target)]; return o
  }, [inv, part, target, ownedMode])

  const pricesMissing = priced.filter(r => !(prices[part][r] > 0)).length
  const setPrice = (r: PartRarity, v: string) => {
    const n = parseFloat(v)
    setPrices({ ...prices, [part]: { ...prices[part], [r]: Number.isFinite(n) && n > 0 ? n : 0 } })
  }
  const applyPaste = () => {
    const parsed = parseBulkPaste(pasteText)
    const parts = Object.keys(parsed) as PartType[]
    if (!parts.length) { setPasteMsg('No prices found. Copy the parts list from RollerCoin\'s marketplace.'); return }
    const next = { ...prices }
    for (const p of parts) next[p] = { ...prices[p], ...parsed[p] }
    setPrices(next)
    setPasteText(''); setPasteOpen(false); setPasteMsg(`Prices updated for ${parts.map(p => PART_LABELS[p].toLowerCase()).join(', ')}.`)
  }
  useEffect(() => { if (!pasteMsg) return; const t = setTimeout(() => setPasteMsg(null), 4000); return () => clearTimeout(t) }, [pasteMsg])

  // every way: buy at each rarity (target down to common) and merge up
  const plans = useMemo(() => [...upTo].reverse().map(r => partPlan(part, r, target, qty, prices, owned, discount, convs)),
    [part, target, qty, prices, owned, discount, convs]) // eslint-disable-line react-hooks/exhaustive-deps
  // the same ways without anything owned: how many parts each starting rarity takes, and their price
  const fresh = useMemo(() => [...upTo].reverse().map(r => partPlan(part, r, target, qty, prices, {}, discount, convs)),
    [part, target, qty, prices, discount, convs]) // eslint-disable-line react-hooks/exhaustive-deps
  const direct = plans[0]
  // selling owned parts (5% marketplace fee): off by default, so the plan only uses what you own
  const sellOn = ownedMode === 'sell'
  // the cheapest mix: at each rarity, buy there or merge from below, whichever is cheaper (owned parts first,
  // or with selling on: each owned part counted at what it would sell for)
  const best = useMemo(() => {
    const b = bestPartPlan(part, target, qty, prices, owned, discount, convs, sellOn)
    return b.feasible ? b : null
  }, [part, target, qty, prices, owned, discount, convs, sellOn])
  // with selling on: the plan without selling (using your parts), to show what selling saves against it
  const keepPlan = useMemo(() => {
    if (!sellOn) return null
    const b = bestPartPlan(part, target, qty, prices, owned, discount, convs, false)
    return b.feasible ? b : null
  }, [part, target, qty, prices, owned, discount, convs, sellOn])
  // what an owned part is worth: the most it can sell for (as it is, or merged up first)
  const worthOf = (r: PartRarity) => ownedWorth(part, r, prices, discount, convs, target)
  // with selling on: what buying the target outright costs (the Best way's "saved" compares what you pay against it)
  const directNet = sellOn ? (prices[part][target] || 0) * qty : null

  const inputCls = 'h-9 w-full bg-tint-0f0b17 border border-slate-700 rounded-lg px-2.5 text-sm text-white tabular-nums focus:outline-none focus:border-purple-500 placeholder:text-slate-600'

  return (
    <div ref={measure} className={cn('max-w-7xl mx-auto px-1 sm:px-4 grid gap-5 items-start', wide ? 'grid-cols-[360px_minmax(0,1fr)]' : 'grid-cols-[minmax(0,1fr)]')}>
      {/* ── left: what you want, prices, what you own ── */}
      <div className="rounded-2xl border border-slate-800 bg-tint-0c0814 p-4 space-y-5">
        <Section>
          <div className="grid grid-cols-3 gap-2">
            {PART_TYPES.map(p => (
              <button key={p} type="button" onClick={() => setPart(p)} aria-pressed={part === p}
                className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-2.5 text-xs font-semibold transition ${part === p ? 'border-purple-400/60 bg-purple-500/15 text-white' : 'border-slate-800 text-slate-400 hover:text-white hover:border-slate-600'}`}>
                <PartIcon part={p} rarity="common" size={36} />
                {PART_LABELS[p]}
              </button>
            ))}
          </div>
        </Section>

        <Section title="Target">
          <div className="grid grid-cols-4 gap-1.5">
            {TARGETS.map(r => (
              <button key={r} type="button" onClick={() => setTarget(r)} aria-pressed={target === r} title={RARITY_LABELS[r]}
                className={`flex flex-col items-center gap-1 rounded-lg border px-1 py-1.5 text-[11px] font-semibold transition ${target === r ? 'border-purple-400/60 bg-purple-500/15 text-white' : 'border-slate-800 text-slate-400 hover:text-white'}`}>
                <PartIcon part={part} rarity={r} size={30} />{RARITY_LABELS[r]}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400" title="How many more you need, on top of what you already have">Quantity needed</span>
            <div className="ml-auto flex items-center rounded-lg border border-slate-700 bg-tint-0f0b17">
              <button type="button" onClick={() => setQty(qty - 1)} className="px-2 py-2 text-slate-400 hover:text-white"><Minus className="h-3.5 w-3.5" /></button>
              <input value={qty} onChange={e => setQty(Number(e.target.value))} inputMode="numeric" className="w-16 bg-transparent text-center text-sm font-bold text-white tabular-nums focus:outline-none" />
              <button type="button" onClick={() => setQty(qty + 1)} className="px-2 py-2 text-slate-400 hover:text-white"><Plus className="h-3.5 w-3.5" /></button>
            </div>
          </div>
        </Section>

        <div className="space-y-2">
          <SectionHead title="Prices" closed={pricesClosed} onToggle={togglePrices}
            summary={priced.length > pricesMissing ? `${priced.length - pricesMissing} set` : undefined} warn={pricesMissing ? `${pricesMissing} missing` : null} action={
          <button type="button" onClick={() => setPasteOpen(o => !o)} title="Paste prices from RollerCoin's marketplace"
            className={`p-1 transition ${pasteOpen ? 'text-purple-300' : 'text-slate-400 hover:text-white'}`}>
            <Clipboard className="h-4 w-4" />
          </button>
          } />
          {!pricesClosed && <>
          {pasteOpen && (
            <div className="space-y-1.5">
              <textarea value={pasteText} onChange={e => setPasteText(e.target.value)} rows={4} placeholder="Copy the parts list from RollerCoin's marketplace and paste it here"
                className="w-full resize-y rounded-lg border border-slate-700 bg-tint-0f0b17 p-2 text-xs font-mono text-slate-200 focus:outline-none focus:border-purple-500 placeholder:text-slate-600" />
              <button type="button" onClick={applyPaste} disabled={!pasteText.trim()} className="h-8 rounded-lg bg-purple-600 px-3 text-xs font-semibold text-white hover:bg-purple-500 disabled:opacity-40">Read prices</button>
            </div>
          )}
          {pasteMsg && <p className="text-[11px] text-emerald-400">{pasteMsg}</p>}
          <div className="space-y-1.5">
            {priced.map(r => (
              <div key={r} className="flex items-center gap-3">
                {/* the picture opens its marketplace page, to check the price */}
                <MarketLink part={part} rarity={r}><PartIcon part={part} rarity={r} size={28} /></MarketLink>
                <label className="relative flex-1">
                  <PriceInput value={prices[part][r] || 0} onChange={n => setPrice(r, String(n))} className={`${inputCls} pr-8 text-right`} />
                  <span className="absolute right-2 top-1/2 -translate-y-1/2"><Rlt /></span>
                </label>
              </div>
            ))}
          </div>
          </>}
        </div>

        <OwnedList title="Owned" fold="parts.owned" values={inv} onSet={setHave} paste={{ placeholder: 'Copy your parts from RollerCoin (Storage → parts: rarity, part, quantity) and paste them here', apply: text => {
            const found = parseOwnedParts(text)
            const n = Object.keys(found).length
            if (!n) return 'No parts found. Copy the list with each part\'s rarity, name and quantity.'
            setMany(found)
            return `Updated ${n} part${n > 1 ? 's' : ''}.`
          } }}
          items={ownable.map(r => ({ id: partIdOf(part, r), label: `${RARITY_LABELS[r]} ${PART_LABELS[part]}`, pic: (size: number) => <PartIcon part={part} rarity={r} size={size - 2} /> }))} />
        <OwnedModePicker mode={ownedMode} onChange={setOwnedMode} />
      </div>

      {/* ── right: the best way, then every way ── */}
      <div className="space-y-5 min-w-0">
        <BestWay best={best} direct={direct} part={part} target={target} qty={qty} sellOn={sellOn} directNet={directNet} hasTargetPrice={(prices[part][target] || 0) > 0} prices={prices} keepPlan={keepPlan} worthOf={worthOf} />

        <Conversion plans={plans} fresh={fresh} part={part} target={target} qty={qty} inv={owned} prices={prices} discount={discount} convs={convs} sellOn={sellOn} />
      </div>
    </div>
  )
}

// rarity colors for the conversion matrix (like the sheet: gold, purple, blue, green, grey)
const TINT: Record<PartRarity, string> = {
  legendary: 'bg-amber-400/15 text-amber-200', epic: 'bg-fixed-purple-500/15 text-fixed-purple-200', rare: 'bg-sky-500/15 text-sky-200',
  uncommon: 'bg-emerald-500/15 text-emerald-200', common: 'bg-slate-500/15 text-slate-200',
}

/**
 * Flip card. Front: how many parts of each lower rarity make one of each rarity (with the forge discount; the target's
 * row: your quantity of it),
 * like the conversion sheet. Back: for your target and quantity, each starting rarity with what you own:
 * total, owned, to buy, parts cost, merge fees, total and what it saves against buying the target.
 */
function Conversion({ plans, fresh, part, target, qty, inv, prices, discount, convs, sellOn = false }: {
  plans: PartPlan[]; fresh: PartPlan[]; part: PartType; target: PartRarity; qty: number
  inv: Record<string, number>; prices: PartPrices; discount: number; convs: ConvTable; sellOn?: boolean
}) {
  // with selling on, owned parts a way uses up count at what they'd sell for (so rows compare fairly)
  const worthOfPlan = (p: PartPlan) => (sellOn ? RARITIES.reduce((sum, r) => sum + (p.used[r] ?? 0) * ownedWorth(part, r, prices, discount, convs, target), 0) : 0)
  const costOf = (p: PartPlan) => p.total + worthOfPlan(p)
  const [flipped, setFlipped] = useState(false)
  // a narrow card: the rows are named by their icon only (the name shows on hover), so the numbers have room
  const [slim, setSlim] = useState(false)
  const measureCard = useCallback((el: HTMLDivElement | null) => {
    if (!el) return
    new ResizeObserver(() => setSlim(el.clientWidth < 460)).observe(el)
  }, [])
  const made = [...RARITIES].reverse().filter(r => r !== 'common') as PartRarity[]            // legendary … uncommon
  const from = RARITIES.filter(r => r !== 'legendary') as PartRarity[]                         // common … epic
  // how many of `r` its row is for: your quantity on the target's row, 1 on the others (the reference chart)
  const countOf = (r: PartRarity) => (r === target ? qty : 1)
  // `n` of `r`, starting from `f` (nothing owned)
  const need = (f: PartRarity, r: PartRarity) => partPlan(part, f, r, countOf(r), prices, {}, discount, convs).buy
  const direct = plans[0]
  const ways = plans.filter(p => p.start !== target)
  // both sides sit in the same grid cell; only the side showing sets the card's height (the other is laid over it,
  // so the short conversion side has no empty space under it)
  const face = (shown: boolean) => cn('rounded-2xl border border-slate-800 bg-tint-0c0814 p-4 [backface-visibility:hidden]',
    shown ? '[grid-area:1/1] min-w-0' : 'absolute inset-0 overflow-hidden')
  const head = (title: string, note?: string) => (
    <div className="mb-3 flex items-center gap-2">
      <h3 className="text-sm font-bold uppercase tracking-wider text-white">{title}</h3>
      {note && <span className="text-[11px] text-slate-500">{note}</span>}
      <button type="button" onClick={() => setFlipped(f => !f)} title={flipped ? 'Show the conversion' : 'Show the prices'}
        className="ml-auto grid h-8 w-8 place-items-center rounded-full border border-purple-400/50 text-purple-200 hover:bg-purple-500/15">
        <Repeat2 className="h-4 w-4" />
      </button>
    </div>
  )
  return (
    <div ref={measureCard} className="min-w-0 [perspective:1600px]">
      <div className={`relative grid grid-cols-[minmax(0,1fr)] transition-transform duration-500 [transform-style:preserve-3d] ${flipped ? '[transform:rotateY(180deg)]' : ''}`}>
        {/* front: the conversion matrix */}
        <div className={face(!flipped)}>
          {head('Parts conversion', discount > 0 ? `forge −${Math.round(discount * 100)}%` : undefined)}
          <div className="overflow-x-auto">
          <table className="w-full table-fixed border-separate border-spacing-1 text-sm">
            <colgroup><col className={slim ? 'w-12' : 'w-[30%]'} />{from.map(f => <col key={f} />)}</colgroup>
            <thead>
              <tr>
                <th />
                {from.map(f => (
                  <th key={f} className="pb-1 text-center" title={`From ${RARITY_LABELS[f]}`}>
                    <span className="inline-flex items-center justify-center gap-1 text-[11px] font-semibold text-slate-400">from<PartIcon part={part} rarity={f} size={24} /><span className="sr-only">{RARITY_LABELS[f]}</span></span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {made.map(r => (
                <tr key={r} className={r === target ? 'outline outline-1 outline-purple-400/50 rounded-lg' : ''}>
                  <td className={`rounded-lg py-2 ${slim ? 'px-1' : 'px-2'} ${TINT[r]}`} title={slim ? `${countOf(r).toLocaleString()} ${RARITY_LABELS[r]}` : undefined}>
                    <span className={cn('flex items-center gap-2 font-semibold', slim && 'justify-center')}><PartIcon part={part} rarity={r} size={24} />{slim ? <span className="sr-only">{countOf(r).toLocaleString()} {RARITY_LABELS[r]}</span> : `${countOf(r).toLocaleString()} ${RARITY_LABELS[r]}`}</span>
                  </td>
                  {from.map(f => RARITIES.indexOf(f) < RARITIES.indexOf(r)
                    ? <td key={f} className={`rounded-lg py-2 text-center font-bold tabular-nums ${slim ? 'px-0.5' : 'px-2'} ${TINT[f]}`}>{need(f, r).toLocaleString()}</td>
                    : <td key={f} />)}
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>

        {/* back: your target and quantity, owned parts included */}
        <div className={cn(face(flipped), '[transform:rotateY(180deg)]')}>
          {head('Prices', `for ${qty.toLocaleString()} ${RARITY_LABELS[target]}`)}
          <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="whitespace-nowrap text-[11px] uppercase tracking-wide text-slate-400 border-b border-slate-800">
                <th className="py-1.5 pr-2 text-left font-semibold">Start from</th>
                <th className="px-2 text-right font-semibold">Total</th>
                <th className="px-2 text-right font-semibold">Owned</th>
                <th className="px-2 text-right font-semibold">To buy</th>
                <th className="px-2 text-right font-semibold">Parts cost</th>
                <th className="px-2 text-right font-semibold">Merge fees</th>
                {sellOn && <th className="px-2 text-right font-semibold" title="What the owned parts it uses would sell for (after the 5% fee)">Owned worth</th>}
                <th className="px-2 text-right font-semibold">Total cost</th>
                <th className="pl-2 text-right font-semibold">Saved</th>
              </tr>
            </thead>
            <tbody>
              {plans.map(p => {
                const f = fresh.find(x => x.start === p.start)!
                const own = p.start === target ? 0 : inv[partIdOf(part, p.start)] ?? 0
                const save = direct.feasible && p.feasible && p.start !== target ? costOf(direct) - costOf(p) : null
                return (
                  <tr key={p.start} className="h-[46px] border-b border-slate-800/60 last:border-0">
                    <td className="pr-2 whitespace-nowrap"><span className="flex items-center gap-2"><PartIcon part={part} rarity={p.start} size={24} /><span className="text-slate-300">{RARITY_LABELS[p.start]}</span></span></td>
                    <td className="px-2 text-right tabular-nums text-slate-200">{f.buy.toLocaleString()}</td>
                    <td className="px-2 text-right tabular-nums text-slate-400">{own ? own.toLocaleString() : '—'}</td>
                    <td className="px-2 text-right tabular-nums font-semibold text-white">{p.start === 'common' ? <span className="font-normal text-slate-600">—</span> : p.buy.toLocaleString()}</td>
                    {p.feasible ? <>
                      <td className="px-2 text-right tabular-nums text-slate-300">{two(p.partsCost)}</td>
                      <td className="px-2 text-right tabular-nums text-slate-300">{two(p.fees)}</td>
                      {sellOn && <td className="px-2 text-right tabular-nums text-amber-300/90">{worthOfPlan(p) ? two(worthOfPlan(p)) : '—'}</td>}
                      <td className="px-2 text-right"><span className="inline-flex items-center gap-1 tabular-nums font-bold text-white">{two(costOf(p))} <Rlt size={14} /></span></td>
                      <td className={`pl-2 text-right tabular-nums ${save == null ? 'text-slate-600' : save > 1e-9 ? 'text-emerald-400' : 'text-slate-500'}`}>{save == null ? '—' : two(Math.max(0, save))}</td>
                    </> : <td colSpan={sellOn ? 5 : 4} className="text-right text-xs text-amber-300/90">{p.start === 'common' ? 'Commons aren\'t sold' : `Add the ${RARITY_LABELS[p.start]} price`}</td>}
                  </tr>
                )
              })}
            </tbody>
          </table>
          </div>
          <p className="mt-2 text-[11px] text-slate-500">Each row starts from one rarity and buys only that rarity. Total is how many of them it takes.{Object.keys(inv).length > 0 && <> Parts you own on the way up are used first{sellOn ? ', valued at what they\'d sell for (Owned worth)' : ''}.</>} The best way above can mix rarities, so it may cost less than any row.</p>
        </div>
      </div>
    </div>
  )
}

/** the cheapest way: what to use and buy (it can mix rarities), then parts, merge fees, total and what it saves */
function BestWay({ best, direct, part, target, qty, sellOn, directNet, hasTargetPrice, prices, keepPlan, worthOf }: {
  best: BestPlan | null; direct: PartPlan; part: PartType; target: PartRarity; qty: number; prices: PartPrices
  keepPlan: BestPlan | null; worthOf: (r: PartRarity) => number
  sellOn: boolean; directNet: number | null; hasTargetPrice: boolean
}) {
  // with selling on: what you pay after the sales (they only sell the parts this merge needs, so they may not cover it all)
  const spent = best ? best.total + (sellOn ? best.saleFees : 0) : 0       // with merging parts up to sell them
  const net = best ? spent - (sellOn ? best.saleIncome : 0) : 0
  // savings vs simply buying the target: owned parts the way uses up count at what they'd sell for
  const worthUsed = (b: BestPlan) => RARITIES.reduce((sum, r) => sum + (b.used[r] ?? 0) * worthOf(r), 0)
  const usedWorth = best && sellOn ? worthUsed(best) : 0
  // against using your parts (no selling): its merge fees and bought parts, plus what the parts it uses up would sell for
  const keepCost = keepPlan ? keepPlan.total + worthUsed(keepPlan) : null
  const vsKeep = sellOn && best && keepPlan && keepCost != null && Object.keys(keepPlan.used).length ? keepCost - (best.total + usedWorth) : null
  // against buying the target: what you pay (after any sales), the same way with selling on or off
  const save = !best ? null : sellOn ? (directNet != null && hasTargetPrice ? directNet - net : null) : direct.feasible ? direct.total - best.total : null

  const list = (m: Partial<Record<PartRarity, number>>) => RARITIES.filter(r => (m[r] ?? 0) > 0).map(r => [r, m[r]!] as const)
  const bought = best ? list(best.buy) : [], crafted = best ? list(best.crafted) : []
  // the way as steps, lowest rarity first: at each rarity, the parts you own, buy, or made from the step before,
  // and (below the target) what they merge into
  const steps = !best ? [] : RARITIES.slice(0, RARITIES.indexOf(target) + 1).flatMap((r, i) => {
    const own = best.used[r] ?? 0, buy = best.buy[r] ?? 0, made = r === target ? 0 : best.crafted[r] ?? 0
    const next = RARITIES[i + 1]
    const into = r !== target && next && (best.crafted[next] ?? 0) > 0 ? { r: next, n: best.crafted[next]! } : null
    return own || made || (buy && into) ? [{ r, own, buy, made, into }] : []
  })
  // the steps as lines: a step that only merges what the step before made (nothing owned or bought added) goes on that
  // step's line
  const runs = steps.reduce<(typeof steps)[]>((acc, st) => {
    const last = acc[acc.length - 1]
    if (last && !st.own && !st.buy && st.into && last[last.length - 1].into?.r === st.r) last.push(st)
    else acc.push([st])
    return acc
  }, [])
  const onlyBuysTarget = bought.length === 1 && bought[0][0] === target && !crafted.length
  const stat = (label: string, value: string, bold = false, cls = 'text-slate-200', how?: string) => (
    <div>
      <p className="text-[11px] text-slate-400">{label}</p>
      <p className={`flex items-center gap-1 text-base tabular-nums ${bold ? 'font-bold text-white' : cls}`}>{value} <Rlt size={16} /></p>
      {how && <p className="text-[10px] tabular-nums text-slate-500">{how}</p>}
    </div>
  )
  /** a labelled group of figures, with its divider on the left */
  const group = (title: string, body: ReactNode, gap = 'gap-2.5') => (
    <div className="border-l border-white/10 pl-5 pr-5">
      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">{title}</p>
      <div className={`flex items-start ${gap}`}>{body}</div>
    </div>
  )
  const sold = sellOn && best != null && best.saleIncome > 0
  const showSave = save != null && !onlyBuysTarget
  // what buying the target outright costs (the saving is that minus what this way costs you)
  const buyCost = sellOn ? directNet ?? 0 : direct.total
  return (
    <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Sparkles className="h-4 w-4 text-emerald-300" />
        <h3 className="text-sm font-bold text-white">Best way to get {qty.toLocaleString()}</h3>
        <PartIcon part={part} rarity={target} size={24} />
      </div>
      {!best ? (
        <p className="text-sm text-amber-300">Add prices (or the parts you own) to work out the best way.</p>
      ) : <>
        <ul className="space-y-1.5">
          {/* in order: sell first (for the RLT), then use what you keep, buy, and merge */}
          {best.sales.map(sale => {
            const market = prices[part][sale.as] || 0   // buyers pay your price + 5%, so list a bit under the market
            return (
              <li key={`sell-${sale.from}`} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-slate-200"
                title={`Listed at ${rlt(sale.price)} RLT each, buyers pay ${rlt(market)} (your price + the 5% fee); you get the listed price`}>
                <Coins className="h-4 w-4 text-amber-300" />
                {sale.as !== sale.from && <>Merge <b className="tabular-nums text-white">{sale.parts.toLocaleString()}</b><PartIcon part={part} rarity={sale.from} size={22} />
                  <span className="text-slate-500">into</span></>}
                {sale.as === sale.from ? 'Sell' : <span className="text-slate-400">and sell</span>} <b className="tabular-nums text-white">{sale.items.toLocaleString()}</b><PartIcon part={part} rarity={sale.as} size={22} />
                <span className="text-slate-400">at <b className="tabular-nums text-slate-200">{rlt(sale.price)}</b>{sale.items > 1 && ' each'}</span>
                {sale.items > 1 && <><span className="text-slate-500">→</span><span className="tabular-nums font-semibold text-amber-300">+{rlt(sale.income)}</span></>}<Rlt size={14} />
                {sale.fees > 0 && <span className="text-[11px] text-slate-500">({rlt(sale.fees)} merge fees)</span>}
              </li>
            )
          })}
          {/* then what to buy */}
          {bought.map(([r, n]) => (
            <li key={`buy-${r}`} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-slate-200">
              <ShoppingCart className="h-4 w-4 text-sky-300" />Buy <b className="tabular-nums text-white">{n.toLocaleString()}</b><MarketLink part={part} rarity={r}><PartIcon part={part} rarity={r} size={22} /></MarketLink>
              <span className="text-slate-400">at <b className="tabular-nums text-slate-200">{rlt(prices[part][r] || 0)}</b>{n > 1 && ' each'}</span>
              {n > 1 && <><span className="text-slate-500">→</span><span className="tabular-nums font-semibold text-white">{rlt(n * (prices[part][r] || 0))}</span></>}<Rlt size={14} />
            </li>
          ))}
          {/* then one line per rarity, lowest first: what you own, bought and made there, and what it merges into */}
          {/* one line per rarity, lowest first; a step that only merges what the one before made carries on the same
              line ("→ merge into 1") */}
          {runs.map(([st, ...more]) => (
            <li key={`step-${st.r}`} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-200">
              {st.into ? <Sparkles className="h-4 w-4 text-purple-300" /> : <Check className="h-4 w-4 text-emerald-400" />}
              {st.into ? 'Merge' : 'Use'}
              {[
                st.own > 0 && <span key="own" className="inline-flex items-center gap-1.5"><b className="tabular-nums text-white">{st.own.toLocaleString()}</b><PartIcon part={part} rarity={st.r} size={22} /><span className="text-slate-400">owned</span></span>,
                st.buy > 0 && <span key="buy" className="inline-flex items-center gap-1.5"><b className="tabular-nums text-white">{st.buy.toLocaleString()}</b><PartIcon part={part} rarity={st.r} size={22} /><span className="text-slate-400">bought</span></span>,
                st.made > 0 && <span key="made" className="inline-flex items-center gap-1.5"><b className="tabular-nums text-white">{st.made.toLocaleString()}</b><PartIcon part={part} rarity={st.r} size={22} /><span className="text-slate-400">merged</span></span>,
              ].filter(Boolean).flatMap((el, i) => (i ? [<span key={`plus-${i}`} className="text-slate-500">+</span>, el] : [el]))}
              {/* what it merges into, then on up while nothing else is added */}
              {[st, ...more].filter(m => m.into).map(m => (
                <span key={m.r} className="inline-flex items-center gap-1.5"><span className="mr-0.5 text-slate-500">→</span><b className="tabular-nums text-white">{m.into!.n.toLocaleString()}</b><PartIcon part={part} rarity={m.into!.r} size={22} /></span>
              ))}
            </li>
          ))}
          {!bought.length && !crafted.length && <li className="text-sm text-emerald-300">You already have enough.</li>}
        </ul>
        {vsKeep != null && vsKeep > 1e-9 && keepPlan && (
          <p className="rounded-lg bg-white/[0.03] px-2.5 py-1.5 text-[11px] text-slate-400">
            Merging your parts instead, you'd pay <b className="text-slate-200">{rlt(keepPlan.total)}</b> RLT. This way comes out <b className="text-emerald-400">{rlt(vsKeep)} RLT</b> better.
          </p>
        )}
        {/* the money in labelled groups, divided by lines: what it costs (parts + fees = spent), what the sales bring
            in, and the result (what you pay and what it saves, each with how it was worked out).
            Each group has its divider on the left; the row is shifted left by it so a group that starts a line hides
            its divider (and its gap) past the clipped edge */}
        <div className="overflow-hidden border-t border-white/10 pt-3">
        <div className="-ml-[21px] flex flex-wrap items-stretch gap-y-3">
          {group('Costs', <>
            {stat('Parts Cost', rlt(best.partsCost))}
            <span className="pt-[18px] text-slate-500">+</span>
            {stat('Merge Fees', rlt(best.fees + (sellOn ? best.saleFees : 0)))}
            <span className="pt-[18px] text-slate-500">=</span>
            {stat(sold ? 'Spent' : 'Total', rlt(spent), !sold)}
          </>)}
          {sold && group('Sales', stat('After 5% Fee', `+${rlt(best.saleIncome)}`, false, 'text-amber-300'))}
          {(sold || showSave) && group('Result', <>
            {sold && (net > 1e-9
              ? stat('You Pay', rlt(net), true, undefined, `${rlt(spent)} spent − ${rlt(best.saleIncome)} sales`)
              : stat('Left Over', `+${rlt(-net)}`, true, undefined, `${rlt(best.saleIncome)} sales − ${rlt(spent)} spent`))}
            {showSave && stat('Saved vs Direct Buy', rlt(Math.max(0, save!)), false, save! > 1e-9 ? 'text-emerald-400' : 'text-slate-400',
              `${rlt(buyCost)} direct buy − ${rlt(sold ? Math.max(0, net) : spent)}${sold ? ' you pay' : ' total'}`)}
          </>, 'gap-6')}
        </div>
        </div>
      </>}
    </div>
  )
}

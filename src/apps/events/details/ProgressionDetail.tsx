import { useEffect, useRef, useState } from 'react'
import { NumberStepper } from '../../../components/NumberStepper'
import { useElementWidth } from '../../../hooks/useElementWidth'
import { Target, Zap, ListChecks, Check, Package, Gift, ChevronDown, Repeat2, Minus, Plus } from 'lucide-react'
import { formatHashrate, RC } from '../../../lib/utils'
import { rcImg } from '../../../lib/rcImage'
import { PART_IDS, PART_LABELS, RARITY_LABELS } from '../../../constants'
import { RarityIcon, RarityCorner } from '../../../components/RarityIcon'
import { multiplierFor, levelAt, type ProgressionData, type EventReward, type BoardTile } from '../../../lib/rcEvents'
import type { DetailProps } from '../eventTypes'
import { RewardsBreakdown } from './RewardTotals'

/**
 * Progression event on one page: on the left your progress (level, points, target), the multiplier
 * from exchanging RLT, and the tasks; on the right every level with its reward. Levels, rewards and
 * tasks come from the admin's paste (event.data); what you type is kept in this browser per event.
 */

type Plan = { level: string; pts: string; target: string; exchanged: string; box: string }
const LS_PLAN = 'rollertoolkit_events_plan_v2'   // { [eventId]: Plan }
const EMPTY_PLAN: Plan = { level: '0', pts: '', target: '', exchanged: '', box: '1.99' }
/** RLT case prices on RollerCoin's store */
const BOX_PRICES = [1.99, 3.99, 11.99, 29.99, 64.98, 129.99]

const readJson = <T,>(k: string, fallback: T): T => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback } catch { return fallback } }
const writeJson = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* ignore */ } }
const fmt = (x: number) => (Number.isInteger(x) ? x : Math.round(x * 100) / 100).toLocaleString()
const num = (s: string) => { const x = Number(String(s).replace(/,/g, '')); return Number.isFinite(x) && x > 0 ? x : 0 }

const REWARD_ICONS = Object.fromEntries(Object.entries(import.meta.glob('../../../assets/rewards/*.{png,webp,svg,gif}', { eager: true, import: 'default' }) as Record<string, string>)
  .map(([p, url]) => [p.split('/').pop()!.replace(/\.\w+$/, '').toLowerCase(), url]))
const COIN_ICONS = Object.fromEntries(Object.entries(import.meta.glob('../../../assets/coins/*.{png,webp,svg,gif}', { eager: true, import: 'default' }) as Record<string, string>)
  .map(([p, url]) => [p.split('/').pop()!.replace(/\.\w+$/, '').toLowerCase(), url]))
const RARITY_BY_LEVEL = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'unreal']

/** the picture for a reward: from the response, else our icons for coins, battery, XP and power */
function imageOf(r: EventReward): string | null {
  if (r.image) return rcImg(r.image)
  if (r.miner) return r.miner.filename || r.itemId ? RC.minerImage(r.miner.filename || r.itemId!) : null
  if (r.rack && r.itemId) return rcImg(`https://static.rollercoin.com/static/img/market/racks/${r.itemId}.png`)
  if (r.type === 'mutation_component' && r.itemId) return RC.partImage(r.itemId)
  if (r.type === 'utility_item' && r.itemId) return rcImg(`https://static.rollercoin.com/static/img/market/utility_items/${r.itemId}.gif`)
  if (r.type === 'battery' && r.itemId) return rcImg(`https://static.rollercoin.com/static/img/market/batteries/${r.itemId}.png`)
  if (r.type === 'money') { const c = (r.label.split(' ').pop() ?? '').toLowerCase(); return REWARD_ICONS[c] ?? COIN_ICONS[c] ?? null }
  if (r.itemId && REWARD_ICONS[r.itemId.toLowerCase()]) return REWARD_ICONS[r.itemId.toLowerCase()]
  if (r.type === 'season_pass_xp') return REWARD_ICONS.season_xp ?? null
  if (r.type === 'battery') return REWARD_ICONS.battery ?? null
  if (r.type === 'power') return REWARD_ICONS.power ?? null
  return null
}

/** what one "action" of a task is, for "N … needed" */
export default function ProgressionDetail({ event }: DetailProps) {
  const key = event.id
  const data = (event.data as ProgressionData | null) ?? null
  const [plans, setPlans] = useState<Record<string, Plan>>(() => readJson(LS_PLAN, {}))
  const [showTotals, setShowTotals] = useState(false)   // the levels panel flips to the total rewards
  // you and the levels side by side only when the window has room (by its width, not the screen's)
  const [rootRef, rootW] = useElementWidth<HTMLDivElement>()
  const sideBySide = rootW >= 760
  const plan = { ...EMPTY_PLAN, ...(plans[key] ?? {}) }
  const set = (k: keyof Plan, v: string) =>
    setPlans(prev => { const next = { ...prev, [key]: { ...EMPTY_PLAN, ...(prev[key] ?? {}), [k]: v } }; writeJson(LS_PLAN, next); return next })

  if (!data || !data.levels.length) return <p className="text-sm text-slate-400">The levels and tasks for this event aren't added yet.</p>
  const rows = data.levels
  const maxLevel = data.maxLevel ?? rows[rows.length - 1].level

  // your total points = what the levels you finished took + the points into the next one
  const level = Math.min(maxLevel, Math.max(0, Math.floor(num(plan.level))))
  const doneXp = level ? rows.find(r => r.level === level)?.xp ?? 0 : 0
  const nextRow = rows.find(r => r.level === level + 1)
  const pts = Math.min(num(plan.pts), nextRow?.levelXp ?? Infinity)
  const total = doneXp + pts
  const reached = levelAt(rows, total)
  const target = rows.find(r => String(r.level) === plan.target && r.level > reached) ?? rows.find(r => r.level === reached + 1) ?? rows[rows.length - 1]
  const need = Math.max(0, target.xp - total)

  const perRlt = data.multipliers.reduce((a, t) => a + t.perUnit / t.amount, 0)
  const maxRlt = data.maxMultiplier && perRlt ? Math.ceil((data.maxMultiplier - 1) / perRlt) : null
  const exchanged = Math.min(num(plan.exchanged), maxRlt ?? Infinity)
  const mult = multiplierFor(data.multipliers, exchanged, data.maxMultiplier)
  // − / + on the RLT exchanged moves by the smallest RLT amount a multiplier counts in
  const rltStep = Math.min(...data.multipliers.map(m => m.amount).filter(x => x > 0), Infinity) === Infinity ? 1 : Math.min(...data.multipliers.map(m => m.amount).filter(x => x > 0))

  // RLT cases: opening one spends its price in RLT, which the "Spend RLT" task turns into points
  const spendTask = data.tasks.find(t => /spend|marketplace/i.test(t.type + ' ' + t.title) && /rlt/i.test(t.type + ' ' + t.title) && !/\$|usd|crypto/i.test(t.title))
  const price = BOX_PRICES.includes(Number(plan.box)) ? Number(plan.box) : BOX_PRICES[0]
  const perBox = spendTask ? price * spendTask.xp * mult : 0
  /** cases to open (from where you are now) to reach a level, and the RLT they cost */
  const casesTo = (xp: number) => (perBox ? Math.ceil(Math.max(0, xp - total) / perBox) : null)
  const rltOf = (cases: number) => fmt(Math.round(cases * price * 100) / 100)
  const casesToTarget = casesTo(target.xp)
  // games: the "get to a higher difficulty level in a game" task gives its points for each such win
  const gameTask = data.tasks.find(t => t.xp > 0 && (/game/i.test(t.type) || /\bgame/i.test(t.title)))
  const perGame = gameTask ? gameTask.xp * mult : 0
  const gamesToTarget = perGame ? Math.ceil(need / perGame) : null

  return (
    <div ref={rootRef} className="grid items-stretch gap-4" style={{ gridTemplateColumns: sideBySide ? 'minmax(0,340px) minmax(0,1fr)' : 'minmax(0,1fr)' }}>
      {/* left: you */}
      <div className="space-y-3">
        <Card icon={<Target className="h-4 w-4 text-sky-300" />} title="Your progress">
          <div className="grid grid-cols-2 gap-2">
            <Field label="Current level">
              <NumberStepper value={level} min={0} max={maxLevel} onChange={v => set('level', String(v))} size="lg" fill label="Current level" />
            </Field>
            <Field label="Current points">
              <input className={inputCls} inputMode="numeric" value={plan.pts} onChange={e => set('pts', e.target.value)} placeholder="0" disabled={!nextRow} />
            </Field>
            <Field label="Target level">
              <NumberStepper value={target.level} min={Math.min(maxLevel, reached + 1)} max={maxLevel} onChange={v => set('target', String(v))} size="lg" fill label="Target level" />
            </Field>
            <Field label="Points needed">
              <p className="h-9 grid items-center rounded-lg bg-white/5 px-2.5 text-sm font-bold text-sky-200 tabular-nums">{need ? fmt(need) : 'Reached ✓'}</p>
            </Field>
          </div>
          {/* every task: what it gives (with the multiplier) and how many of it reach the target level */}
          {data.tasks.length > 0 && (
            <div className="space-y-1.5 border-t border-white/10 pt-3">
              <div className="flex items-center gap-2">
                <ListChecks className="h-4 w-4 text-purple-300" />
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Tasks · to Lvl {target.level}</span>
                {spendTask && (
                  <select className="ml-auto h-7 rounded-md border border-slate-700 bg-tint-0f0b17 px-1.5 text-xs text-slate-100 focus:outline-none focus:border-purple-500" value={price}
                    onChange={e => set('box', e.target.value)} title="RLT case you open" aria-label="RLT case">
                    {BOX_PRICES.map(b => <option key={b} value={b}>{b} RLT case</option>)}
                  </select>
                )}
              </div>
              <ul className="space-y-1.5">
                {data.tasks.map(t => {
                  const isSpend = t === spendTask
                  const each = isSpend ? perBox : t.xp * mult
                  const times = need && each > 0 ? Math.ceil(need / each) : null
                  return (
                    <li key={t.id} className="flex items-center gap-3 rounded-lg bg-white/5 px-2.5 py-2">
                      <span className="min-w-0 leading-tight">
                        <span className="block text-sm text-slate-100">{t.title}</span>
                        <span className="block text-[11px] tabular-nums text-slate-400">
                          {fmt(t.xp)}{mult !== 1 && <span className="font-semibold text-amber-200"> ×{fmt(mult)} = {fmt(t.xp * mult)}</span>}
                        </span>
                      </span>
                      <span className="ml-auto shrink-0 text-right tabular-nums leading-tight">
                        {!need ? <Check className="inline h-4 w-4 text-green-400" />
                          : times == null ? <span className="text-sm text-slate-500">—</span>
                          : <>
                              <span className="block text-sm font-bold text-sky-200">{fmt(times)}{isSpend ? (times === 1 ? ' case' : ' cases') : '×'}</span>
                              {isSpend && <span className="block text-[11px] text-slate-400">{rltOf(times)} RLT</span>}
                            </>}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </Card>

        <Card icon={<Zap className="h-4 w-4 text-amber-300" />} title="Multiplier"
          aside={data.multipliers.map(m => `x${fmt(m.perUnit)} for each ${fmt(m.amount)} RLT${m.ttlHours ? ` · lasts ${fmt(m.ttlHours)}h` : ''}`).join(' · ')}>
          <div className="grid grid-cols-2 gap-2">
            <Field label="RLT exchanged">
              <NumberStepper value={exchanged} min={0} max={maxRlt ?? 1000} step={rltStep} onChange={v => set('exchanged', String(v))} size="lg" fill label="RLT exchanged" />
            </Field>
            <Field label="Multiplier">
              <p className="h-9 grid items-center rounded-lg bg-white/5 px-2.5 text-sm font-bold text-amber-200 tabular-nums">×{fmt(mult)}</p>
            </Field>
          </div>
        </Card>

      </div>

      {/* right: the levels; flips over (the button at the top right) to everything they give, added up, like the Puzzle board */}
      {/* as tall as the left column (scrolls inside); on narrow screens, below it with its own height */}
      <div className={`relative [perspective:1600px] ${sideBySide ? '' : 'h-[70vh] min-h-[300px]'}`}>
        <button type="button" onClick={() => setShowTotals(f => !f)} title={showTotals ? 'Show the levels' : 'Show the totals'} aria-pressed={showTotals}
          className="absolute -top-2 -right-2 z-20 grid h-8 w-8 place-items-center rounded-full border border-yellow-300/70 bg-tint-1d1730 text-yellow-200 shadow-lg hover:bg-tint-2a2140">
          <Repeat2 className="h-4 w-4" />
        </button>
        <div className={`absolute inset-0 transition-transform duration-500 [transform-style:preserve-3d] ${showTotals ? '[transform:rotateY(180deg)]' : ''}`}>
          {/* front: every level */}
          <div className={`absolute inset-0 overflow-y-auto rounded-xl border border-slate-800 bg-tint-1d1730 [backface-visibility:hidden] ${showTotals ? 'pointer-events-none' : ''}`} aria-hidden={showTotals}>
              <table className="w-full text-xs [&_tr>*:last-child]:pr-9">
                <thead className="sticky top-0 z-10 bg-tint-241c38 text-[11px] uppercase tracking-wide text-slate-400">
                  <tr>
                    <th className="px-2 py-2 text-center w-12">Lvl</th>
                    <th className="px-2 text-right">Total</th>
                    <th className="px-2 text-right">Points</th>
                    <th className="pl-8 pr-2 text-left" colSpan={2}>Reward</th>
                    {perBox > 0 && <><th className="px-2 text-right whitespace-nowrap" title={`${price} RLT cases to open from where you are now`}>Cases</th><th className="px-2 text-right" title="RLT for those cases">RLT</th></>}
                  </tr>
                </thead>
                <tbody>
                  {rows.map(r => {
                    const done = total >= r.xp
                    // cases (and their RLT) to open from where you are now to reach this level
                    const cum = casesTo(r.xp) ?? 0
                    const on = r.level === target.level
                    return (
                      <tr key={r.level} onClick={() => !done && set('target', String(r.level))}
                        className={`border-t border-slate-800 ${done ? 'opacity-45' : 'cursor-pointer hover:bg-white/5'} ${on ? 'bg-purple-500/15' : ''}`}>
                        <td className="px-2 py-2 text-center font-semibold text-white whitespace-nowrap">{done ? <Check className="inline h-3.5 w-3.5 text-green-400" /> : r.level}</td>
                        <td className="px-2 text-right tabular-nums text-slate-300">{fmt(r.xp)}</td>
                        <td className="px-2 text-right tabular-nums text-slate-300">{fmt(r.levelXp)}</td>
                        <td className="pl-8 pr-1 py-1 w-24">{r.rewards.map((w, i) => <RewardPic key={i} r={w} />)}</td>
                        <td className="px-2 py-1.5 text-left min-w-[130px]">{r.rewards.length ? r.rewards.map((w, i) => <RewardText key={i} r={w} />) : '—'}</td>
                        {perBox > 0 && (done
                          ? <td colSpan={2} className="px-2 text-right text-slate-500">—</td>
                          : <>
                              <td className="px-2 text-right tabular-nums text-slate-200 whitespace-nowrap">{fmt(cum)}</td>
                              <td className="px-2 text-right tabular-nums font-semibold text-sky-200 whitespace-nowrap">{rltOf(cum)}</td>
                            </>)}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
          </div>
          {/* back: the total rewards */}
          <div className={`absolute inset-0 overflow-y-auto rounded-xl border border-yellow-300/40 bg-tint-1d1730 p-3 [backface-visibility:hidden] [transform:rotateY(180deg)] ${showTotals ? '' : 'pointer-events-none'}`} aria-hidden={!showTotals}>
            <h4 className="font-display font-bold text-white mb-2">Total Rewards</h4>
            <RewardsBreakdown tiles={toTiles(rows.flatMap(r => r.rewards))} />
          </div>
        </div>
      </div>
    </div>
  )
}

/** level rewards in the Puzzle board's shape, so the totals look the same: "200 RST", "Repair Kit x3", miners */
/** level rewards as reward tiles, so the totals can be shown like a board's (Puzzle uses it too) */
export function toTiles(rewards: EventReward[]): BoardTile[] {
  return rewards.map((r, i) => {
    const part = r.type === 'mutation_component' && r.itemId ? PART_IDS[r.itemId] : null
    const label = r.miner ? r.miner.name || r.label
      : r.type === 'money' ? r.label
      // bonus power: its amount and days are the name ("50.000 Ph/s for 7 days"), one each (its amount isn't a count)
      : r.type === 'power' ? `${r.label.replace(/\s+power\b/, '')} x1`
      : part ? `${RARITY_LABELS[part.rarity]} ${PART_LABELS[part.part]} x${r.amount}`
      : `${labelOf(r).replace(/\s*x[\d,]+$/i, '')} x${Math.max(1, r.amount || 1)}`
    return {
      id: `${i}`, sort: i, cells: r.rack?.cells ?? 1, type: r.miner ? 'miner' : r.type, label, image: imageOf(r),
      miner: r.miner ? { power: r.miner.power, bonus: r.miner.bonus, level: r.miner.level, filename: r.miner.filename ?? '' } : undefined,
    }
  })
}

/** the reward's name, without repeats: "Battery", "Speed Up Item", "Bonus power", "1,000 Common Wires" */
function labelOf(r: EventReward): string {
  const part = r.type === 'mutation_component' && r.itemId ? PART_IDS[r.itemId] : null   // older saves said "Component Title"
  if (part) return `${r.amount.toLocaleString()} ${RARITY_LABELS[part.rarity]} ${PART_LABELS[part.part]}`
  if (r.type === 'power') return 'Bonus power'
  if (r.type === 'money' || r.miner || r.rack || r.box || r.type === 'season_pass_xp' || r.type === 'mutation_component') return r.label
  // items: just the name, with "x10" only when there's more than one ("10 Utility Item" in older saves)
  const m = r.label.match(/^([\d,]+)\s+(.+)$/)
  const name = (m ? m[2] : r.label).replace(/\s*x[\d,]+$/i, '')
  return r.amount > 1 ? `${name} x${r.amount.toLocaleString()}` : name
}
/** the yellow line under a name: a miner's power | bonus, bonus power's amount and days */
function subOf(r: EventReward): string | null {
  if (r.miner) return `${formatHashrate(r.miner.power)} | ${fmt(r.miner.bonus)}%`
  if (r.type === 'power') {
    const days = r.label.match(/for ([\d.]+) days?/)?.[1]
    return `${formatHashrate(r.amount)}${days ? ` · ${days} day${days === '1' ? '' : 's'}` : ''}`
  }
  return null
}

export function RewardText({ r }: { r: EventReward }) {
  // only miners get a second line (power | bonus); bonus power keeps its amount, since the name alone doesn't say it
  return (
    <div className="leading-tight">
      <p className="text-sm text-slate-100">{labelOf(r)}</p>
      {subOf(r) && <p className="text-[11px] font-semibold text-yellow-300 tabular-nums">{subOf(r)}</p>}
    </div>
  )
}

export function RewardPic({ r }: { r: EventReward }) {
  const src = imageOf(r)
  const pixel = !!(r.miner || r.rack)
  return (
    <span className="relative mx-auto flex h-10 w-[72px] items-center justify-center">
      {src
        ? <img src={src} alt="" loading="lazy" className="max-h-10 max-w-[72px] object-contain" style={{ imageRendering: pixel ? 'pixelated' : undefined }}
            onError={e => { e.currentTarget.style.display = 'none' }} />
        : r.box ? <Package className="h-7 w-7 text-amber-300" /> : <Gift className="h-7 w-7 text-amber-300" />}
      {r.miner && <RarityCorner rarity={RARITY_BY_LEVEL[r.miner.level] ?? 'common'} />}
    </span>
  )
}

const inputCls = 'h-9 w-full bg-tint-0f0b17 border border-slate-700 rounded-lg px-2.5 text-sm text-slate-100 focus:outline-none focus:border-purple-500 disabled:opacity-50'

function Card({ icon, title, aside, children }: { icon: React.ReactNode; title: string; aside?: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-tint-1d1730 p-3 space-y-2.5">
      <h4 className="flex items-center gap-2 text-sm font-semibold text-white">{icon}{title}
        {aside && <span className="ml-auto text-[11px] font-semibold text-amber-200">{aside}</span>}
      </h4>
      {children}
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block text-[11px] text-slate-400 space-y-1"><span className="block">{label}</span>{children}</label>
}

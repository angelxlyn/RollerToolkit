import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useElementWidth } from '../../hooks/useElementWidth'
import { liveCurrencies, rowsOf } from '../../lib/liveLeague'
import { motion, AnimatePresence } from 'framer-motion'
import {
  RefreshCw,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Wifi,
  WifiOff,
  Edit3,
  TrendingUp,
  BarChart3,
  DollarSign,
  ClipboardPaste,
  CheckCircle,
  X,
  Clock,
  Calculator,
  Trophy,
  Settings,
  Camera,
  Check,
  Plus,
  User,
  SlidersHorizontal,
  Target,
  CircleDollarSign,
} from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { Spinner } from '../../components/ui/Spinner'
import { ErrorState } from '../../components/ui/ErrorState'
import { UsernameFetch } from '../../components/UsernameFetch'
import { useRcLeague } from '../../lib/rcLeague'
import { fetchLatestBlockRewardUpdate, type BlockRewardChange } from '../../lib/blockRewardUpdates'
import { useOptionalWindowManager } from '../../desktop/windowStore'
import { renderEarningsImage, copyEarningsImage } from './earningsImage'
import { PowerSplitMenu, readSplit, EMPTY_SPLIT, type PowerSplitState } from './PowerSplitMenu'
import { SortMenu, type EarningsSort } from './SortMenu'
import { WithdrawalTimer } from './WithdrawalTimer'
import { bankBalances, readOwner, setOwner, sameAccount, hasBalances, CHANGED, type Account } from './balances'
import { AllLeagues } from './AllLeagues'
import { LeagueComparison } from './LeagueComparison'
import { useGoalVisible } from '../../desktop/widgets'
import { formatEta, etaDate, LS_EARNINGS_DAILY, EARNINGS_DAILY_EVENT } from '../../lib/eta'
import type { RcUserLookup } from '../../lib/rcProfile'
import { useBlockSettings } from '../../hooks/useBlockSettings'
import { useLeagues } from '../../hooks/useLeagues'
import { usePrices } from '../../hooks/usePrices'
import { CURRENCY_CONFIG } from '../../constants'
import { formatCrypto, RC } from '../../lib/utils'
import { useMoney, setCurrency, formatFiat, Money } from '../../lib/fiat'
import { HoverTip, type TipRow } from '../../components/HoverTip'
import { CurrencySelect } from '../../components/CurrencySelect'
import { leagueImageUrl } from '../../lib/leagues'
import type { CurrencyKey } from '../../types'

// ── Types ─────────────────────────────────────
type PowerUnit = 'Gh/s' | 'Th/s' | 'Ph/s' | 'Eh/s' | 'Zh/s' | 'Yh/s'
const POWER_UNITS: PowerUnit[] = ['Gh/s', 'Th/s', 'Ph/s', 'Eh/s', 'Zh/s', 'Yh/s']

// Market coins first; in-game coins (RLT, RST, HMT) always last
const CURRENCY_ORDER: CurrencyKey[] = [
  'btc', 'ltc', 'bnb', 'pol', 'xrp', 'doge', 'eth', 'trx', 'sol', 'algo', 'usdt', 'rlt', 'rst', 'hmt',
]

// ── Custom period: one or more parts, e.g. 5 days + 3 hours ──
type PeriodUnit = 'hours' | 'days' | 'weeks' | 'months'
interface PeriodPart { value: number; unit: PeriodUnit }
const PERIOD_UNITS: { unit: PeriodUnit; one: string; many: string; days: number }[] = [
  { unit: 'hours', one: 'hour', many: 'hours', days: 1 / 24 },
  { unit: 'days', one: 'day', many: 'days', days: 1 },
  { unit: 'weeks', one: 'week', many: 'weeks', days: 7 },
  { unit: 'months', one: 'month', many: 'months', days: 30 },
]
const LS_PERIOD = 'rollertoolkit_custom_period_parts'
function loadPeriodParts(): PeriodPart[] {
  try {
    const v = JSON.parse(localStorage.getItem(LS_PERIOD) || 'null')
    if (Array.isArray(v) && v.length) return v.filter(x => PERIOD_UNITS.some(u => u.unit === x?.unit)).map(x => ({ value: Math.max(0, Number(x.value) || 0), unit: x.unit }))
  } catch { /* fall through */ }
  // earlier single value + unit settings
  const val = parseFloat(localStorage.getItem('rollertoolkit_custom_period_val') ?? '')
  const unit = localStorage.getItem('rollertoolkit_custom_period_unit') as PeriodUnit | null
  return [{ value: val > 0 ? val : 12, unit: unit && PERIOD_UNITS.some(u => u.unit === unit) ? unit : 'hours' }]
}
const periodDays = (parts: PeriodPart[]) => parts.reduce((s, p) => s + p.value * (PERIOD_UNITS.find(u => u.unit === p.unit)?.days ?? 0), 0)
function periodLabel(parts: PeriodPart[]) {
  const txt = parts.filter(p => p.value > 0).map(p => {
    const u = PERIOD_UNITS.find(x => x.unit === p.unit)!
    return `${p.value} ${p.value === 1 ? u.one : u.many}`
  }).join(' ')
  return txt || '0 hours'
}

const LS_MODE = 'rollertoolkit_earnings_mode'
const LS_COLS = 'rollertoolkit_visible_cols_v2'
/** a block's length as m:ss (10:05), or h:mm:ss from an hour */
const clock = (sec: number) => {
  const t = Math.max(0, Math.round(sec)), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), x = t % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`
}
const LS_SPLIT = 'rollertoolkit_power_split'

const MIN_WITHDRAWALS: Partial<Record<CurrencyKey, number | null>> = {
  btc: 0.00085, ltc: 3, bnb: 0.06, pol: 300, xrp: 40,
  doge: 220, eth: 0.014, trx: 300, sol: 0.6, algo: null, usdt: null,
}

interface PastedCurrencyData {
  networkPowerGh: number
  perBlock: number
  blockTimeSec?: number   // from RollerCoin's live league response (the last block's length)
}


// ── Power helpers ─────────────────────────────
function toGh(value: number, unit: PowerUnit): number {
  switch (unit) {
    case 'Th/s': return value * 1_000
    case 'Ph/s': return value * 1_000_000
    case 'Eh/s': return value * 1_000_000_000
    case 'Zh/s': return value * 1_000_000_000_000
    case 'Yh/s': return value * 1_000_000_000_000_000
    default: return value
  }
}

/** "3h", "4d 6h", "2y 10d" — how long until a balance reaches the minimum withdrawal. */
function ghToDisplay(gh: number): { value: number; unit: PowerUnit } {
  if (gh >= 1e15) return { value: gh / 1e15, unit: 'Yh/s' }
  if (gh >= 1e12) return { value: gh / 1e12, unit: 'Zh/s' }
  if (gh >= 1e9) return { value: gh / 1e9, unit: 'Eh/s' }
  if (gh >= 1e6) return { value: gh / 1e6, unit: 'Ph/s' }
  if (gh >= 1_000) return { value: gh / 1_000, unit: 'Th/s' }
  return { value: gh, unit: 'Gh/s' }
}

function parseUnitToGh(value: number, unitStr: string): number {
  const u = unitStr.toLowerCase()
  if (u.includes('yh')) return value * 1e15
  if (u.includes('zh')) return value * 1e12
  if (u.includes('eh')) return value * 1e9
  if (u.includes('ph')) return value * 1e6
  if (u.includes('th')) return value * 1_000
  return value
}

/** a block reward as it is, every digit (no rounding to a few decimals; float noise past 12 digits dropped) */
function exactAmount(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '-'
  return Number(value.toPrecision(12)).toLocaleString('en-US', { maximumFractionDigits: 20, useGrouping: false })
}

// ── Paste parser ──────────────────────────────
/** "just now", "12 min ago", "3 h ago" */
function agoText(iso: string): string {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  const h = Math.floor(min / 60), m = min % 60
  return m ? `${h} h ${m} min ago` : `${h} h ago`
}

function parseLiveLeague(text: string): Record<string, PastedCurrencyData> | null {
  const t = text.trim()
  if (!t.startsWith('{') && !t.startsWith('[')) return null
  const out: Record<string, PastedCurrencyData> = {}
  // several responses may be pasted one after another
  for (const chunk of t.split(/(?<=\})\s*(?=\{)/)) {
    let json: any
    try { json = JSON.parse(chunk) } catch { continue }
    for (const [key, c] of Object.entries(liveCurrencies(rowsOf(json)))) {
      if (c) out[key] = { networkPowerGh: c.networkPowerGh, perBlock: c.perBlock, ...(c.blockTimeSec ? { blockTimeSec: c.blockTimeSec } : {}) }
    }
  }
  return Object.keys(out).length ? out : null
}

function parsePaste(text: string): {
  parsed: Record<string, PastedCurrencyData>
  count: number
  errors: string[]
} {
  const parsed: Record<string, PastedCurrencyData> = {}
  const errors: string[] = []

  const SYMBOL_MAP: Record<string, CurrencyKey> = {
    rst: 'rst', rlt: 'rlt', btc: 'btc', ltc: 'ltc', bnb: 'bnb',
    pol: 'pol', matic: 'pol', xrp: 'xrp', doge: 'doge', eth: 'eth',
    trx: 'trx', sol: 'sol', algo: 'algo', hmt: 'hmt', usdt: 'usdt',
  }

  const VALID_SYMBOLS = new Set([
    'RLT', 'RST', 'BTC', 'LTC', 'BNB', 'POL', 'MATIC', 'XRP', 'DOGE', 'ETH', 'TRX', 'SOL', 'ALGO', 'HMT', 'USDT'
  ])

  // RollerCoin's live league response (league-power-distribution-info, or user-power-distribution-info):
  // current network power, reward per block (in the coin's smallest unit) and the last block's length
  const live = parseLiveLeague(text)
  if (live) return { parsed: live, count: Object.keys(live).length, errors }

  const lines = text.split('\n').map(l => l.trim()).filter(Boolean)

  let i = 0
  while (i < lines.length) {
    const lineUpper = lines[i].toUpperCase()
    if (!VALID_SYMBOLS.has(lineUpper)) {
      i++
      continue
    }

    const symbolRaw = lineUpper.toLowerCase()
    const key = SYMBOL_MAP[symbolRaw]
    if (!key) {
      i++
      continue
    }

    let networkPowerGh: number | null = null
    let perBlock: number | null = null

    for (let j = i + 1; j < Math.min(i + 20, lines.length); j++) {
      const lookUpper = lines[j].toUpperCase()
      // If we encounter a new symbol that is not immediately adjacent, we started another block
      if (j > i + 2 && VALID_SYMBOLS.has(lookUpper)) {
        break
      }

      const cleanLine = lines[j].toLowerCase().replace(/\s+/g, ' ')

      if (cleanLine.includes('power')) {
        // Try matching inline power e.g., "Power: 31.103 Zh/s"
        const m = lines[j].match(/power\s*:?\s*([\d,]+\.?\d*)\s*(Yh|Zh|Eh|Ph|Th|Gh)\/s/i)
        if (m) {
          networkPowerGh = parseUnitToGh(parseFloat(m[1].replace(/,/g, '')), m[2])
        } else if (j + 1 < lines.length) {
          // Try matching next line
          const mNext = lines[j + 1].trim().match(/^([\d,]+\.?\d*)\s*(Yh|Zh|Eh|Ph|Th|Gh)\/s/i)
          if (mNext) {
            networkPowerGh = parseUnitToGh(parseFloat(mNext[1].replace(/,/g, '')), mNext[2])
          }
        }
      }

      if (cleanLine.includes('per block')) {
        // Try matching inline per block e.g., "Per block: 13.672 POL"
        const m = lines[j].match(/per\s+block\s*:?\s*([\d,]+\.?\d*)/i)
        if (m) {
          perBlock = parseFloat(m[1].replace(/,/g, ''))
        } else if (j + 1 < lines.length) {
          // Try matching next line
          const mNext = lines[j + 1].trim().match(/^([\d,]+\.?\d*)/)
          if (mNext) {
            perBlock = parseFloat(mNext[1].replace(/,/g, ''))
          }
        }
      }
    }

    if (networkPowerGh != null && perBlock != null) {
      parsed[key] = { networkPowerGh, perBlock }
    }
    i++
  }

  return { parsed, count: Object.keys(parsed).length, errors }
}

// the paste history was taken out: its old saved list is cleared from the browser
try { localStorage.removeItem('rollertoolkit_paste_history') } catch { /* storage unavailable */ }

function formatTs(ts: number) {
  return new Date(ts).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

/** the results card's tabs */
const RESULT_TABS = [['earnings', 'Earnings', Calculator], ['withdraw', 'Withdrawal Timer', Clock], ['goal', 'Goal', Target], ['placement', 'Rank Up', TrendingUp], ['leagues', 'All Leagues', Trophy]] as const

// ── Source badge ──────────────────────────────
/** `compact`: only the signal icon (the source's name on hover), for very narrow windows */
function SourceBadge({ source, isStale, compact = false }: { source: string; isStale: boolean; compact?: boolean }) {
  const colors: Record<string, string> = {
    binance: 'text-yellow-300/80 border-yellow-600/25 bg-yellow-500/5',
    coingecko: 'text-green-300/80 border-green-600/25 bg-green-500/5',
    cached: 'text-slate-400 border-slate-600 bg-slate-800',
    fallback: 'text-red-400 border-red-700/50 bg-red-900/20',
  }
  return (
    // where the coin prices come from (a coin in the source's colour); a clock when they may be out of date
    <div title={isStale ? 'Prices may be out of date' : source === 'fallback' ? 'Prices: built-in fallback values' : `Prices from ${source === 'coingecko' ? 'CoinGecko' : source.charAt(0).toUpperCase() + source.slice(1)}`}
      className={`flex items-center gap-1.5 text-xs font-medium ${compact ? 'p-1' : 'px-1 py-1'} ${(isStale ? colors.cached : colors[source] ?? colors.fallback).split(' ')[0]}`}>
      {isStale ? <Clock className="h-3 w-3" /> : <CircleDollarSign className="h-3 w-3" />}
      {!compact && (isStale ? 'Stale' : source === 'coingecko' ? 'CoinGecko' : source.charAt(0).toUpperCase() + source.slice(1))}
    </div>
  )
}

// ── Collapsible section ───────────────────────
function CollapsibleSection({ title, icon, defaultOpen = false, children }: {
  title: string
  icon: React.ReactNode
  defaultOpen?: boolean
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="bg-tint-1a1328 border border-slate-700/50 rounded-2xl overflow-hidden shadow-[0_4px_24px_rgba(0,0,0,0.4)]">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between p-4 hover:bg-slate-800/30 transition-colors cursor-pointer focus:outline-none focus:bg-slate-800/20"
      >
        <div className="flex items-center gap-2">
          {icon}
          <span className="font-display font-semibold text-white">{title}</span>
        </div>
        {open ? <ChevronUp className="h-4 w-4 text-slate-400" /> : <ChevronDown className="h-4 w-4 text-slate-400" />}
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="content"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="border-t border-slate-700/50">
              {children}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}


// ── Main page ─────────────────────────────────
/** a coin price: cents for big prices, more digits for small ones ($97,123.45 · $0.2104 · $0.00001234) */
const formatPrice = (v: number) => `$${v.toLocaleString('en-US', v >= 100 ? { maximumFractionDigits: 2 } : { maximumSignificantDigits: 4 })}`


export default function EarningsCalculator() {
  // the window can be narrow on a wide screen: squeeze the controls by the window's width, not the screen's
  const [box, boxW] = useElementWidth<HTMLDivElement>()
  const narrow = boxW > 0 && boxW < 560
  // which table columns fit: by the window's width (the sm/md/lg breakpoints follow the whole screen)
  const show = { sm: boxW === 0 || boxW >= 600, md: boxW === 0 || boxW >= 740, lg: boxW === 0 || boxW >= 900 }
  const { rewards, times, loading: settingsLoading, error: settingsError, refetch: refetchSettings } = useBlockSettings()
  const { leagues, loading: leaguesLoading, error: leaguesError, refetch: refetchLeagues } = useLeagues()
  const { priceData, loading: pricesLoading, fetchPrices } = usePrices()
  // money in the player's chosen currency (US dollars by default); hovering shows US dollars too
  const money = useMoney()

  const [power, setPower] = useState<string>('100')
  const [unit, setUnit] = useState<PowerUnit>('Gh/s')
  const [selectedLeague, setSelectedLeague] = useState<string>('')
  const leagueByName = useMemo(() => new Map(leagues.map(league => [league.name.toUpperCase(), league])), [leagues])
  const selectedLeagueEntry = leagueByName.get(selectedLeague.toUpperCase())
  const selectedLeagueMinPowerGh = selectedLeagueEntry?.min_power_gh
  const selectedLeagueImage = leagueImageUrl(selectedLeagueEntry?.id)
  useEffect(() => {
    if (!leagues.length) return
    const current = leagueByName.get(selectedLeague.toUpperCase())
    // no league yet: a username fetched before the leagues loaded waits for its league (else the first league won,
    // and Fetch right after opening left you on Bronze I with your power)
    const waiting = pendingProfileLeagueRef.current ? leagueByName.get(pendingProfileLeagueRef.current) : undefined
    if (!current) setSelectedLeague(waiting?.name ?? leagues[0].name)
    else if (current.name !== selectedLeague) setSelectedLeague(current.name)
  }, [leagues, leagueByName, selectedLeague])
  const [leagueDropdownOpen, setLeagueDropdownOpen] = useState(false)
  // League stats (network power, reward per block, block time) straight from RollerCoin
  const live = useRcLeague(selectedLeague)
  // after fetching a username (its league may have just changed): refresh that league's stats, collecting new live ones if old
  const [collectAfterFetch, setCollectAfterFetch] = useState(false)
  useEffect(() => {
    if (!collectAfterFetch) return
    setCollectAfterFetch(false)
    live.refresh()
  }, [collectAfterFetch, selectedLeague]) // eslint-disable-line react-hooks/exhaustive-deps
  const [blockNotice, setBlockNotice] = useState<{
    id: string
    syncedAt: string
    source?: 'daily' | 'live'
    changes: BlockRewardChange[]
    sheetPushErrors?: string[]
    failedLeagues?: { league: string; error: string }[]
    error?: string
  } | null>(null)
  // leagues folded in the reward-change popup (side-by-side leagues fold together)
  const [foldedLeagues, setFoldedLeagues] = useState<Set<string>>(() => new Set())
  // the latest report, kept so the popup can be opened again after it's closed
  // the block reward popup covers the whole page, so it only shows while the calculator is the window in front
  // (it waits while you're in another app or the calculator is minimized, and shows when you come back)
  const wm = useOptionalWindowManager()
  const calculatorInFront = !wm || (wm.activeId === 'earnings' && wm.windows.some(w => w.id === 'earnings' && !w.minimized))
  const [lastBlockUpdate, setLastBlockUpdate] = useState<NonNullable<typeof blockNotice> | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    fetchLatestBlockRewardUpdate(controller.signal)
      .then(update => {
        if (!update || controller.signal.aborted) return
        if (update.changes.length > 0) setLastBlockUpdate(update)
        const noticeKey = 'rollertoolkit_block_reward_update_seen'
        try {
          if (localStorage.getItem(noticeKey) === update.id) return
          localStorage.setItem(noticeKey, update.id)
        } catch { /* the notice still works when storage is unavailable */ }
        if (update.changes.length > 0 || update.sheetPushErrors.length > 0 || update.failedLeagues.length > 0) setBlockNotice(update)
      })
      // the report is extra: if it can't load (offline, a cut-off request…), say nothing; the calculator still works
      .catch(error => { if (!controller.signal.aborted) console.warn('Block reward report:', error instanceof Error ? error.message : error) })
    return () => controller.abort()
  }, [live.collectedAt]) // eslint-disable-line react-hooks/exhaustive-deps
  // new live stats collected (opening, refresh or a username fetch): every league's rewards and block times changed too
  useEffect(() => { if (live.collectedAt) refetchSettings() }, [live.collectedAt]) // eslint-disable-line react-hooks/exhaustive-deps

  const [showPaste, setShowPasteState] = useState(false)
  // the league the player chose in the paste window ("Applying to"), over the one found in the paste; cleared on close
  const [pasteLeagueChoice, setPasteLeagueChoice] = useState<string | null>(null)
  const setShowPaste = (v: boolean) => { setShowPasteState(v); if (!v) { setPasteLeagueChoice(null); setPasteLeagueOpen(false) } }
  const [pasteLeagueOpen, setPasteLeagueOpen] = useState(false)
  const pasteLeagueRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!pasteLeagueOpen) return
    const close = (e: MouseEvent) => { if (!pasteLeagueRef.current?.contains(e.target as Node)) setPasteLeagueOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [pasteLeagueOpen])
  const [showSettings, setShowSettings] = useState(false)
  const [pasteText, setPasteText] = useState('')
  const [pasteResult, setPasteResult] = useState<Record<string, PastedCurrencyData>>({})
  const [pasteCount, setPasteCount] = useState(0)
  const [pasteErrors, setPasteErrors] = useState<string[]>([])
  const [pasteApplied, setPasteApplied] = useState(false)
  const [pasteLeague, setPasteLeague] = useState('')
  const [pasteTime, setPasteTime] = useState<number | null>(null)


  // Ref to skip clearing paste when league is changed by a paste apply
  const skipPasteClearRef = React.useRef(false)
  const pendingProfileLeagueRef = React.useRef<string | null>(null)
  useEffect(() => {
    const pendingTitle = pendingProfileLeagueRef.current
    if (!pendingTitle) return
    const league = leagueByName.get(pendingTitle)
    if (!league) return
    pendingProfileLeagueRef.current = null
    skipPasteClearRef.current = true
    setSelectedLeague(league.name)
  }, [leagueByName])

  // the results wait until the user gives something to work with (a username, a league, their power or a paste):
  // before that the table would only show a made-up power in the first league
  const [started, setStarted] = useState(false)

  // Username lookup: set league + current power from the player's public profile
  // the latest leagues and league for a lookup's answer: Fetch pressed while the page was still loading answered with
  // the render it was pressed in (no leagues yet), so the league was never set and you stayed on Bronze I
  const latest = React.useRef({ leagueByName, selectedLeague })
  latest.current = { leagueByName, selectedLeague }
  const applyProfile = (data: RcUserLookup) => {
    setStarted(true)
    const { leagueByName, selectedLeague } = latest.current
    const title = data.profile.leagueTitle?.toUpperCase()
    const profileLeague = title ? leagueByName.get(title)?.name : undefined
    pendingProfileLeagueRef.current = profileLeague ? null : title ?? null
    if (profileLeague && profileLeague !== selectedLeague) {
      skipPasteClearRef.current = true // keep our power instead of the league's minimum
      setSelectedLeague(profileLeague)
    }
    const { value, unit: u } = ghToDisplay(data.power.current_power)
    setPower(value % 1 === 0 ? String(value) : value.toFixed(3))
    setUnit(u)
    setFetchedName(data.profile.name || data.profileName)
    setProfileReal({ league: profileLeague ?? title ?? selectedLeague, powerGh: data.power.current_power,
      account: { id: data.userId || data.profileName, name: data.profile.name || data.profileName, username: data.profileName } })
    setCollectAfterFetch(true)   // and get new live stats for that league, if the saved ones are old
  }

  const [overrides, setOverrides] = useState<Partial<Record<CurrencyKey, { reward?: number | null; blockTime?: number | null }>>>({}) // null = field cleared while typing
  // Block reward + block time: Auto = fetched from RollerCoin (or pasted), Manual = your values
  const [blockMode, setBlockModeState] = useState<'auto' | 'manual'>(() => (localStorage.getItem('rollertoolkit_block_mode') === 'manual' ? 'manual' : 'auto'))
  const setBlockMode = (m: 'auto' | 'manual') => { setBlockModeState(m); localStorage.setItem('rollertoolkit_block_mode', m) }
  const manual = blockMode === 'manual' ? overrides : {}

  // Preferred API selection
  const [preferredApi, setPreferredApi] = useState<string>(() => {
    const saved = localStorage.getItem('rollertoolkit_preferred_api')
    return (saved && saved !== 'auto' && saved !== 'coincap') ? saved : 'binance'
  })

  // Columns visibility selection settings. Network Power, Block Reward and Block Time became choices too (Network
  // Power used to always show): a choice saved before that gets Network Power added once, as it's on by default
  const [visibleCols, setVisibleCols] = useState<string[]>(() => {
    const DEFAULT_COLS = ['netPower', 'perBlock', 'perDay', 'perWeek', 'perMonth']
    try {
      const saved = localStorage.getItem(LS_COLS)
      if (saved) return JSON.parse(saved)
      const old = localStorage.getItem('rollertoolkit_visible_cols')
      return old ? ['netPower', ...(JSON.parse(old) as string[])] : DEFAULT_COLS
    } catch {
      return DEFAULT_COLS
    }
  })

  // Custom period (e.g. 5 days + 3 hours)
  const [periodParts, setPeriodPartsState] = useState<PeriodPart[]>(loadPeriodParts)
  const setPeriodParts = (parts: PeriodPart[]) => {
    setPeriodPartsState(parts)
    localStorage.setItem(LS_PERIOD, JSON.stringify(parts))
  }
  const customDays = periodDays(periodParts)
  const customLabel = periodLabel(periodParts)
  // a narrow window: instead of hiding columns that don't fit, one earnings column with a switch for which one it
  // shows (Daily / Weekly / …; Per Block joins the switch too when it's very narrow), so every column can be seen
  const [periodPick, setPeriodPick] = useState<string>('perDay')
  const tinyTable = boxW > 0 && boxW < 480
  const compactTable = boxW > 0 && boxW < 900
  const periodOptions = ([
    ...(tinyTable ? [['perBlock', 'Per Block']] : []),
    ['perDay', 'Daily'], ['perWeek', 'Weekly'], ['perMonth', 'Monthly'], ['perYear', 'Yearly'], ['perCustom', `Per ${customLabel}`],
  ] as [string, string][]).filter(([k]) => visibleCols.includes(k))
  const switching = compactTable && periodOptions.length > 1
  const pickedPeriod = periodOptions.some(([k]) => k === periodPick) ? periodPick : periodOptions[0]?.[0]
  /** whether a period column (or Per Block) is in the table */
  const colOn = (key: string) => visibleCols.includes(key) && (!switching || (key === 'perBlock' && !tinyTable) || key === pickedPeriod)
  /** a column's heading; the switching column's heading is a menu of the columns it can show */
  const periodHead = (key: string, label: string) => {
    if (!switching || key !== pickedPeriod) return label
    return (
      <span className="relative inline-flex items-center justify-end">
        <select value={pickedPeriod} onChange={e => setPeriodPick(e.target.value)} aria-label="Which earnings to show"
          className={`cursor-pointer appearance-none rounded-md border border-slate-700 bg-tint-0f0b17 py-1 text-right font-semibold uppercase tracking-wide text-purple-200 focus:border-purple-400 focus:outline-none ${tinyTable ? 'pl-1.5 pr-5 text-[11px]' : 'pl-2 pr-6 text-xs'}`}>
          {periodOptions.map(([k, l]) => <option key={k} value={k} className="normal-case">{l}</option>)}
        </select>
        <ChevronDown className="pointer-events-none absolute right-1.5 h-3.5 w-3.5 text-purple-300" />
      </span>
    )
  }

  // Input: Automatic (fetch by username) or Manual (league + power); collapsible
  const [inputMode, setInputModeState] = useState<'auto' | 'manual'>(() => (localStorage.getItem(LS_MODE) === 'manual' ? 'manual' : 'auto'))
  const setInputMode = (m: 'auto' | 'manual') => { setInputModeState(m); localStorage.setItem(LS_MODE, m); setInputOpen(true) }
  const [inputOpen, setInputOpen] = useState(true)
  const [fetchedName, setFetchedName] = useState<string | null>(null)
  // the player's own league and power, from the last username fetch: the saved balances (Withdrawal Timer, Goal)
  // grow only at these real earnings, never at a power split, a typed power or another league being tried out
  const [profileReal, setProfileReal] = useState<{ league: string; powerGh: number; account: Account } | null>(null)
  // whose account the saved balances are (set when a balance is typed, or by the first fetch after that)
  const [owner, setOwnerState] = useState<Account | null>(readOwner)
  useEffect(() => { const f = () => setOwnerState(readOwner()); window.addEventListener(CHANGED, f); return () => window.removeEventListener(CHANGED, f) }, [])
  const fetchedAccount = profileReal?.account ?? null
  useEffect(() => {
    if (fetchedAccount && !owner && hasBalances()) setOwner(fetchedAccount)
    // your account fetched again: keep its shown name and username current (they can change; the id doesn't)
    else if (fetchedAccount && owner && sameAccount(fetchedAccount, owner) && (fetchedAccount.name !== owner.name || fetchedAccount.username !== owner.username)) setOwner(fetchedAccount)
  }, [fetchedAccount, owner])

  // Power split simulation (% of power per coin)
  const [split, setSplitState] = useState<PowerSplitState>(() => {
    try { return readSplit(JSON.parse(localStorage.getItem(LS_SPLIT) || 'null')) } catch { return EMPTY_SPLIT }
  })
  const setSplit = (v: PowerSplitState) => { setSplitState(v); localStorage.setItem(LS_SPLIT, JSON.stringify(v)) }
  // Table order: highest USD per day, or fastest to reach the minimum withdrawal
  // (remembered; USD until the player picks something else)
  const [sortBy, setSortByState] = useState<EarningsSort>(() => (localStorage.getItem('rollertoolkit_earnings_sort') === 'withdraw' ? 'withdraw' : 'usd'))
  const setSortBy = (v: EarningsSort) => { setSortByState(v); localStorage.setItem('rollertoolkit_earnings_sort', v) }

  // Screenshot
  // the results card's tabs: the earnings table, or the withdrawal timer
  type ResultTab = 'earnings' | 'withdraw' | 'goal' | 'placement' | 'leagues'
  const [tab, setTabState] = useState<ResultTab>(() => {
    const t = localStorage.getItem('rollertoolkit_earnings_tab')
    return t === 'withdraw' || t === 'goal' || t === 'placement' || t === 'leagues' ? t : 'earnings'
  })
  const setTab = (t: ResultTab) => { setTabState(t); try { localStorage.setItem('rollertoolkit_earnings_tab', t) } catch { /* ignore */ } }
  // before anything is entered the tabs still show, on All Leagues; another tab says what to enter (and opens once it is)
  const [preTab, setPreTab] = useState<ResultTab>('leagues')
  useEffect(() => { if (started && preTab !== 'leagues') { setTab(preTab); setPreTab('leagues') } }, [started]) // eslint-disable-line react-hooks/exhaustive-deps
  const [goalVisible, setGoalVisible] = useGoalVisible()
  const [shotBusy, setShotBusy] = useState(false)
  const [shotMsg, setShotMsg] = useState<string | null>(null)

  // Fetch prices on mount — don't block rendering on this
  useEffect(() => { fetchPrices() }, [fetchPrices])

  // Auto-fill power when league changes
  useEffect(() => {
    if (selectedLeagueMinPowerGh == null) return
    // Skip clearing paste if the league change was triggered by a paste
    if (skipPasteClearRef.current) {
      skipPasteClearRef.current = false
      return
    }
    const minGh = selectedLeagueMinPowerGh
    if (minGh >= 0) {
      const { value, unit: u } = ghToDisplay(minGh)
      setPower(value % 1 === 0 ? String(value) : value.toFixed(3))
      setUnit(u)
    }
    setOverrides({})
    setPasteResult({})
    setPasteApplied(false)
    setPasteLeague('')
    setPasteTime(null)
  }, [selectedLeague, selectedLeagueMinPowerGh])

  // which league pasted stats are for: RollerCoin's league page (a whole-page copy) lists every league, so searching the
  // text for any league name went wrong (a Diamond III paste was saved as Platinum III). The league shown is the line
  // just before "My Power"; without that (only the stats copied), the league picked. The window's "Applying to" shows it
  const pasteLeagueFound = (() => {
    const lines = pasteText.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
    const at = lines.findIndex(l => /^my power$/i.test(l))
    return (at > 0 ? leagues.find(l => l.name.toUpperCase() === lines[at - 1].toUpperCase())?.name : undefined) ?? selectedLeague
  })()
  const pasteLeagueTarget = pasteLeagueChoice ?? pasteLeagueFound

  const handleApplyPaste = () => {
    const { parsed, count, errors } = parsePaste(pasteText)
    setPasteErrors(errors)
    if (count === 0) {
      setPasteErrors(['No currencies detected. Make sure you copied the full league stats text from RollerCoin.'])
      return
    }

    // Attempt to detect league from paste text to auto-select it
    // which league the stats are for: RollerCoin's league page (a whole-page copy) lists every league, so searching the
    // text for any league name went wrong (a Diamond III paste was saved as Platinum III). The league shown is the line
    // just before "My Power"; without that (only the stats copied), the league the window says it applies to
    const detectedLeague = pasteLeagueTarget

    // prevent the league-change effect from resetting overrides/paste (only when the league really changes: otherwise the
    // effect doesn't run, and the flag stayed on to skip the next real change, keeping a pasted league's stats)
    if (detectedLeague !== selectedLeague) skipPasteClearRef.current = true
    setSelectedLeague(detectedLeague)
    setStarted(true)

    setPasteResult(parsed)
    setPasteCount(count)
    setPasteApplied(true)
    setPasteLeague(detectedLeague)
    setPasteTime(Date.now())

    setPasteText('')
    setShowPaste(false)
  }

  const handleClearPaste = () => {
    setPasteResult({})
    setPasteCount(0)
    setPasteErrors([])
    setPasteApplied(false)
    setPasteLeague('')
    setPasteTime(null)
    setPasteText('')
  }

  const handlePreferredApiChange = (val: string) => {
    setPreferredApi(val)
    localStorage.setItem('rollertoolkit_preferred_api', val)
    fetchPrices(true)  // true forces fresh live api download
  }

  const toggleColumn = (col: string) => {
    const updated = visibleCols.includes(col)
      ? visibleCols.filter(c => c !== col)
      : [...visibleCols, col]
    setVisibleCols(updated)
    localStorage.setItem(LS_COLS, JSON.stringify(updated))
  }

  const rewardRow = rewards.find(r => r.league === selectedLeague)
  const timeRow = times.find(t => t.league === selectedLeague)
  const userPowerGh = toGh(parseFloat(power || '0') || 0, unit)

  // ── Build earnings rows ──
  const earnings = (() => {
    const prices = priceData?.prices as unknown as Record<string, number> ?? {}
    const rows = []

    for (const currency of CURRENCY_ORDER) {

      // Priority: your override > pasted stats > RollerCoin (live) > saved database values
      const dbReward = (rewardRow?.[currency] as number | null | undefined) ?? null
      const dbBlockTime = (timeRow?.[currency] as number | null | undefined) ?? null
      const pasted = pasteResult[currency]
      const fromRc = live.data?.currencies[currency]
      // with RollerCoin data, a currency it doesn't list isn't mined in this league
      if (live.data && !fromRc && !pasted) continue
      const autoReward = pasted?.perBlock ?? fromRc?.perBlock ?? dbReward
      const autoBlockTime = pasted?.blockTimeSec ?? fromRc?.blockTimeSec ?? dbBlockTime
      // (a half-typed manual value like 0 block time falls back to the fetched one)
      const mReward = manual[currency]?.reward, mTime = manual[currency]?.blockTime
      const reward = mReward != null && mReward >= 0 ? mReward : autoReward
      const blockTime = mTime != null && mTime > 0 ? mTime : autoBlockTime
      if (reward == null || blockTime == null || !(blockTime > 0)) continue
      const netPowerGh = pasted?.networkPowerGh ?? fromRc?.networkPowerGh ?? 0

      // Power split: your power on the coins you mine now ("Currently Mining") is already inside their network power, so
      // it comes out of it (that's the network power shown for them), and what they show is all of your power as if
      // already inside that smaller network; power you move to a coin is added to its network, so you earn less
      // there than its plain number. Coins outside the split stay as they are (all of your power, as normally shown).
      const pct = split.to[currency] ?? 0
      const fromPct = split.from[currency] ?? 0
      const splitOn = Object.keys(split.from).length > 0 || Object.keys(split.to).length > 0
      const fromAny = Object.values(split.from).some(v => (v ?? 0) > 0)
      // only "Currently Mining" filled in (nothing to switch to): checking what you earn now with your split. Each of those
      // coins keeps its all-your-power row like the rest, with a second row under it for your split (its % of your power
      // against its network, which already holds it)
      const checkOnly = fromAny && !Object.values(split.to).some(v => (v ?? 0) > 0)
      const role: 'to' | 'from' | 'other' | null = !splitOn ? null : pct > 0 ? 'to' : fromPct > 0 ? 'from' : 'other'
      const baseNet = Math.max(0, netPowerGh - userPowerGh * fromPct / 100)
      // without a split, your power is already part of the network (never smaller than yours: a coin nobody mines
      // gives you the whole block)
      const inNetwork = (myPower: number) => Math.max(netPowerGh, myPower)
      const myPower = role === 'to' ? userPowerGh * pct / 100 : userPowerGh
      const netAfter = role === 'to' ? baseNet + myPower
        : role === 'from' ? (checkOnly ? inNetwork(myPower) : Math.max(baseNet, myPower))
        : inNetwork(myPower)
      const share = netAfter > 0 ? myPower / netAfter : 0
      const fullShare = inNetwork(userPowerGh) > 0 ? userPowerGh / inNetwork(userPowerGh) : 0
      // what this coin's share of your power earns now, before the split (for the total under the table)
      const nowShare = fromPct > 0 && inNetwork(userPowerGh) > 0 ? (userPowerGh * fromPct / 100) / inNetwork(userPowerGh) : 0
      const blocksPerDay = 86400 / blockTime
      const perBlock = share * reward
      const perDay = perBlock * blocksPerDay
      const perWeek = perDay * 7
      const perMonth = perDay * 30
      const perYear = perDay * 365

      const perCustom = perDay * customDays

      const cfg = CURRENCY_CONFIG[currency]
      const usdPerDay = cfg.inGame ? null : (prices[currency] ?? 0) * perDay
      const fullUsdPerDay = cfg.inGame ? null : (prices[currency] ?? 0) * fullShare * reward * blocksPerDay
      const nowUsdPerDay = cfg.inGame ? null : (prices[currency] ?? 0) * nowShare * reward * blocksPerDay
      const minWithdraw = MIN_WITHDRAWALS[currency] ?? null
      const withdrawDays = minWithdraw != null && perDay > 0 ? minWithdraw / perDay : null

      rows.push({
        currency, reward, blockTime, netPowerGh, netShown: role === 'from' ? (checkOnly ? netPowerGh : baseNet) : role === 'to' ? netAfter : netPowerGh, checkOnly,
        // a "Currently Mining" coin while checking your split: its % of your power, and your split's part of the row's
        // values (for its second row)
        splitPct: role === 'from' && checkOnly ? fromPct : null,
        splitRatio: role === 'from' && checkOnly && fullShare > 0 ? nowShare / fullShare : 0, role, nowUsdPerDay,
        perBlock, perDay, perWeek, perMonth, perYear, perCustom, usdPerDay, fullUsdPerDay, pct, minWithdraw, withdrawDays,
        // what the saved balances grow at: how your power is split now (the split's "Currently Mining" side, the coins you mine),
        // or all of your power on each coin without one. Moving power to other coins is only a test, so it's left out
        realPerDay: (fromAny ? nowShare : fullShare) * reward * blocksPerDay,
        autoReward, autoBlockTime,
        fromPaste: !!pasted, fromLive: !pasted && !!fromRc,
        hasOverride: manual[currency]?.reward != null || manual[currency]?.blockTime != null,
      })
    }

    if (sortBy === 'withdraw') {
      // fastest to reach the minimum withdrawal first; coins without one go last
      rows.sort((a, b) => (a.withdrawDays ?? Infinity) - (b.withdrawDays ?? Infinity) || (b.usdPerDay ?? 0) - (a.usdPerDay ?? 0))
    } else {
      // highest USD per day first, as shown (a power split moves a coin up or down)
      rows.sort((a, b) => (b.usdPerDay ?? 0) - (a.usdPerDay ?? 0))
    }

    // in-game coins (RLT, RST, HMT) always last, also when sorted by USD
    return [
      ...rows.filter(r => !CURRENCY_CONFIG[r.currency].inGame),
      ...rows.filter(r => CURRENCY_CONFIG[r.currency].inGame),
    ]
  })()

  // Share each coin's coins-per-day with the desktop widgets (goal time estimate)
  const dailyKey = earnings.map(r => `${r.currency}:${r.perDay}`).join('|') + `|${inputMode}|${fetchedName}`
  useEffect(() => {
    if (!dailyKey) return
    try {
      localStorage.setItem(LS_EARNINGS_DAILY, JSON.stringify({
        at: Date.now(), league: selectedLeague, perDay: Object.fromEntries(earnings.map(r => [r.currency, r.perDay])),
        // whose earnings: the fetched username, or the typed power in Manual
        source: inputMode === 'auto' && fetchedName ? fetchedName : `${power} ${unit} (manual)`,
      }))
      window.dispatchEvent(new Event(EARNINGS_DAILY_EVENT))
    } catch { /* ignore */ }
  }, [dailyKey]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Power split + screenshot ──
  const powerText = `${power} ${unit}`
  // the split's total: what the moved power earns, against what it earns now where it is
  const splitOn = earnings.some(r => r.role)
  const splitUsd = earnings.filter(r => r.role === 'to').reduce((sum, r) => sum + (r.usdPerDay ?? 0), 0)
  const splitNowUsd = earnings.filter(r => r.role === 'from').reduce((sum, r) => sum + (r.nowUsdPerDay ?? 0), 0)
  const splitCheckOnly = earnings.some(r => r.checkOnly)

  const takeScreenshot = async () => {
    setShotBusy(true); setShotMsg(null)
    try {
      const prices = priceData?.prices as unknown as Record<string, number> ?? {}
      type ColDef = { key: string; label: string; mult: number; get: (r: { perBlock: number; perDay: number; perWeek: number; perMonth: number; perYear: number; perCustom: number }) => number }
      const allCols: ColDef[] = [
        { key: 'perBlock', label: 'Per Block', mult: 0, get: r => r.perBlock },
        { key: 'perDay', label: 'Daily', mult: 1, get: r => r.perDay },
        { key: 'perWeek', label: 'Weekly', mult: 7, get: r => r.perWeek },
        { key: 'perMonth', label: 'Monthly', mult: 30, get: r => r.perMonth },
        { key: 'perYear', label: 'Yearly', mult: 365, get: r => r.perYear },
        { key: 'perCustom', label: `Per ${customLabel}`, mult: customDays, get: r => r.perCustom },
      ]
      const colDefs = allCols.filter(c => visibleCols.includes(c.key as never))
      const blob = await renderEarningsImage({
        league: selectedLeague,
        leagueIcon: selectedLeagueImage ?? undefined,
        power: powerText,
        columns: ['Network Power', ...colDefs.map(c => c.label), 'Withdraw in'],
        rows: earnings.map(r => {
          const cfg = CURRENCY_CONFIG[r.currency]
          const usdDay = cfg.inGame ? null : (prices[r.currency] ?? 0) * r.perDay
          const np = ghToDisplay(r.netPowerGh)
          return {
            symbol: cfg.symbol, label: cfg.label, icon: RC.currencyIcon(r.currency),
            cells: [
              { main: `${np.value.toFixed(3)} ${np.unit}`, muted: true },
              ...colDefs.map(c => ({
                main: formatCrypto(c.get(r), r.currency),
                usd: usdDay != null && c.mult > 0 ? money(usdDay * c.mult).text : undefined,
              })),
              { main: r.withdrawDays != null ? formatEta(r.withdrawDays) : '—', sub: r.withdrawDays != null ? etaDate(r.withdrawDays) : undefined },
            ],
          }
        }),
      })
      await copyEarningsImage(blob)
      setShotMsg('Copied')
    } catch (e) {
      setShotMsg(e instanceof Error ? e.message : 'Could not copy the screenshot')
    } finally {
      setShotBusy(false)
      setTimeout(() => setShotMsg(null), 2500)
    }
  }

  const overrideCount = earnings.filter(r => r.hasOverride).length
  const isLoading = leaguesLoading || (settingsLoading && !live.data && !live.loading)
  // your real earnings: fetched by username, your own league and power (not a typed power or another league), RollerCoin's
  // block rewards (not manual ones), all of your power (a power split is only a test). null while trying something else
  const isReal = inputMode === 'auto' && !!profileReal && sameAccount(fetchedAccount, owner) && selectedLeague.toUpperCase() === profileReal.league.toUpperCase() && blockMode === 'auto'
    && Math.abs(userPowerGh - profileReal.powerGh) <= Math.max(1, profileReal.powerGh * 1e-3)
  const realRates: Partial<Record<CurrencyKey, number>> | null = isReal ? Object.fromEntries(earnings.map(r => [r.currency, r.realPerDay])) : null
  // those changed (new league stats, your power or league after a fetch) and have settled: the saved balances bank what
  // they earned at the old rate, then go on at the new one. Nothing while testing, or before any earnings are known
  const rateSig = realRates ? earnings.map(r => `${r.currency}:${r.realPerDay}`).join('|') : ''
  useEffect(() => {
    if (!realRates || isLoading || live.loading || !earnings.some(r => r.realPerDay > 0)) return
    bankBalances(earnings.map(r => ({ currency: r.currency, perDay: r.realPerDay })))
  }, [rateSig, isLoading, live.loading]) // eslint-disable-line react-hooks/exhaustive-deps
  const marketCurrencies: CurrencyKey[] = ['btc', 'ltc', 'bnb', 'pol', 'xrp', 'doge', 'eth', 'trx', 'sol', 'algo', 'usdt']

  const handleOverrideChange = useCallback((c: CurrencyKey, f: 'reward' | 'blockTime', v: string) => {
    setOverrides(prev => ({ ...prev, [c]: { ...prev[c], [f]: v === '' ? null : parseFloat(v) } }))
  }, [])

  /** a coin's price beside its name; hovering shows the price now, 24 hours ago and the change */
  const CoinPrice = ({ coin }: { coin: CurrencyKey }) => {
    if (CURRENCY_CONFIG[coin].inGame) return null
    const now = (priceData?.prices as unknown as Record<string, number> | undefined)?.[coin] ?? 0
    if (!now) return null
    const change = coin === 'usdt' ? undefined : priceData?.changes?.[coin as keyof NonNullable<typeof priceData.changes>]
    const ago = change != null ? now / (1 + change / 100) : null
    const basis = priceData?.changeBasis === 'utc-day' ? 'today 00:00 UTC' : '24h ago'
    // in the chosen currency, with US dollars beside it
    const local = money.code !== 'USD' && money.rate
    const p = (v: number) => local ? `${formatFiat(v * money.rate!, money.code)} · ${formatPrice(v)}` : formatPrice(v)
    const tip: TipRow[] = [['Now', p(now)]]
    if (ago != null) tip.push([`${basis[0].toUpperCase()}${basis.slice(1)}`, p(ago)])
    if (change != null) tip.push(['Change', <span key="c" className={change > 0 ? 'text-green-400' : change < 0 ? 'text-red-400' : ''}>{`${change >= 0 ? '+' : ''}${change.toFixed(2)}%`}</span>])
    return (
      <HoverTip rows={tip} className={`cursor-help text-xs font-normal tabular-nums ${change == null || change === 0 ? 'text-slate-400' : change > 0 ? 'text-green-400' : 'text-red-400'}`}>
        {money.code !== 'USD' && money.rate ? formatFiat(now * money.rate, money.code) : formatPrice(now)}
      </HoverTip>
    )
  }

  // the league's network power: shown in both Automatic and Manual (it's needed either way)
  const networkPower = (
    <div>
      <label className="text-sm font-semibold text-slate-300 mb-1.5 block">League Network Power</label>
      {pasteApplied ? (
        <div className="flex items-center gap-2 h-[42px]">
          <div className="flex-1 flex items-center gap-2 px-3 py-2 bg-green-900/20 border border-green-700/30 rounded-xl overflow-hidden">
            <CheckCircle className="h-4 w-4 text-green-400 shrink-0" />
            <span className="text-xs text-green-400 font-medium truncate">{pasteCount} {pasteCount === 1 ? 'currency' : 'currencies'} · {pasteLeague}</span>
          </div>
          <button onClick={() => setShowPaste(true)} title="Re-paste" className="text-slate-400 hover:text-purple-400 transition-colors p-1.5 rounded-lg hover:bg-slate-700/50">
            <Edit3 className="h-4 w-4" />
          </button>
          <button onClick={handleClearPaste} title="Clear" className="text-slate-400 hover:text-red-400 transition-colors p-1.5 rounded-lg hover:bg-slate-700/50">
            <X className="h-4 w-4" />
          </button>

        </div>
      ) : (
        <div className="flex gap-2">
          {live.data || live.loading ? (
            <div className={`flex-1 h-[42px] flex items-center gap-2 px-3 rounded-xl overflow-hidden border ${live.data ? 'bg-green-900/20 border-green-700/30' : 'bg-slate-800/40 border-slate-700'}`}>
              {(live.loading && !live.data) || live.collecting
                ? <RefreshCw className="h-4 w-4 text-slate-400 animate-spin shrink-0" />
                : <CheckCircle className="h-4 w-4 text-green-400 shrink-0" />}
              <span className={`text-xs font-medium truncate ${live.data ? 'text-green-400' : 'text-slate-400'}`}>
                {live.collecting ? 'Updating live stats…' : live.data ? `${live.data.basis === 'live' ? 'Live' : 'Daily average'} · ${Object.keys(live.data.currencies).length} currencies` : 'Getting league stats…'}
              </span>
              <button onClick={live.refresh} disabled={live.loading} title="Refresh from RollerCoin"
                className="ml-auto text-slate-400 hover:text-purple-400 disabled:opacity-50 transition-colors p-1 rounded-lg">
                <RefreshCw className={`h-3.5 w-3.5 ${live.loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          ) : null}
          <Button variant="outline" className={`${live.data || live.loading ? 'px-3' : 'flex-1'} h-[42px]`} onClick={() => setShowPaste(true)} icon={<ClipboardPaste className="h-4 w-4" />} title="Paste league stats instead">
            {live.data || live.loading ? '' : 'Paste Stats'}
          </Button>
        </div>
      )}
      <p className="text-xs text-slate-500 mt-1">
        {pasteApplied && pasteTime
          ? `Pasted stats from ${formatTs(pasteTime)}`
          : live.data?.basis === 'live' && live.data.capturedAt
            ? `Live stats from RollerCoin, read ${agoText(live.data.capturedAt)}.`
            : live.data
            ? `League stats from ${live.data.date} (UTC).`
            : live.error
              ? live.error
              : 'Click Paste Stats to set the network details'}
      </p>
    </div>
  )

  return (
    <div ref={box} className="space-y-6">
      {leaguesError && (
        <ErrorState
          title="Could not load leagues"
          message={leaguesError}
          onRetry={() => { refetchLeagues() }}
          className="py-8"
        />
      )}

      {/* ── First container (Consists ONLY of: League, Your Mining Power, and Network Power) ── */}
      <Card padding="none">
        {/* Automatic (fetch by RollerCoin name) or Manual (league + power); folds away after a fetch */}
        {/* one row at any width: the switch shrinks (smaller padding, then icons only) before the collapse button wraps */}
        {/* the whole row opens and folds it (its buttons do their own thing; picking Username or Power opens it) */}
        <div onClick={e => { if (!(e.target as Element).closest('button')) setInputOpen(o => !o) }}
          className={`flex cursor-pointer items-center px-3 py-2 ${tinyTable ? 'gap-1.5' : 'gap-3'}`}>
          <div role="tablist" aria-label="How to enter your power" className="inline-flex shrink-0 gap-1 p-1 rounded-xl bg-slate-900/70 border border-slate-800">
            {([['auto', 'Username', User], ['manual', 'Power', SlidersHorizontal]] as const).map(([id, label, Icon]) => (
              <button
                key={id} type="button" role="tab" aria-selected={inputMode === id}
                onClick={() => { setInputMode(id); setInputOpen(true) }}
                title={id === 'auto' ? 'Fetch your power by RollerCoin username' : 'Choose the league and type your power'}
                className={`flex items-center gap-2 whitespace-nowrap py-1 rounded-lg text-sm font-medium transition-all ${boxW > 0 && boxW < 330 ? 'px-2' : tinyTable ? 'px-2' : 'px-3'} ${inputMode === id
                  ? 'bg-purple-500/20 text-white border border-purple-400/50'
                  : 'text-slate-400 hover:text-white border border-transparent'}`}
              >
                <Icon className="h-4 w-4 shrink-0" />{label}
              </button>
            ))}
          </div>
          {/* the latest block reward changes (the popup, opened again) */}
          {lastBlockUpdate && (
            <button type="button" onClick={() => setBlockNotice(lastBlockUpdate)} title="Latest Block Reward Changes"
              className={`ml-auto inline-flex shrink-0 items-center gap-2 rounded-lg text-sm font-medium text-slate-300 hover:text-white ${narrow ? 'p-1.5 hover:bg-slate-800' : 'border border-slate-700 px-2.5 py-1.5 hover:border-purple-400/60'}`}>
              <BarChart3 className="h-4 w-4 text-purple-300" />
              {!narrow && <span>Block Reward Changes</span>}
            </button>
          )}
          <button
            type="button" onClick={() => setInputOpen(o => !o)} aria-expanded={inputOpen}
            className={`${lastBlockUpdate ? '' : 'ml-auto'} shrink-0 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800`} title={inputOpen ? 'Collapse' : 'Expand'}
          >
            {inputOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>

        {inputOpen && (<>
        {inputMode === 'auto' && (
          // the username doesn't need the whole row: the league's network power sits beside it, as in Manual
          <div className={`grid gap-4 px-4 pb-4 pt-2 ${narrow ? 'grid-cols-1' : 'grid-cols-2'}`}>
            <div>
              <label className="text-sm font-semibold text-slate-300 mb-1.5 block">Username</label>
              <UsernameFetch scope="earnings" onLoaded={applyProfile} fallbackHint="Or switch to Power to choose the league and type your power." />
            </div>
            {networkPower}
          </div>
        )}
        {inputMode === 'manual' && (
        // by the window's width (sm: followed the whole screen, so a narrow window got three squeezed columns):
        // three side by side when there's room, else league and power side by side with network power below, else stacked
        <div className={`grid gap-4 px-4 pb-4 pt-2 ${boxW === 0 || boxW >= 760 ? 'grid-cols-3' : boxW >= 520 ? 'grid-cols-2 [&>*:last-child]:col-span-2' : 'grid-cols-1'}`}>
          <>
          {/* 1. League */}
          <div className="relative">
            <label className="text-sm font-semibold text-slate-300 mb-1.5 block">League</label>
            <button
              type="button"
              id="leagueSelectorBtn"
              onClick={() => setLeagueDropdownOpen(!leagueDropdownOpen)}
              className="w-full bg-tint-0f0b17 border border-slate-700 hover:border-slate-650 rounded-xl text-sm text-white px-3.5 py-1.5 flex items-center justify-between transition-colors focus:outline-none focus:border-purple-500"
            >
              <div className="flex items-center gap-2.5">
                {selectedLeagueImage ? (
                  <img
                    src={selectedLeagueImage}
                    alt=""
                    className="h-8 w-8 object-contain filter drop-shadow-[0_1px_4px_rgba(0,0,0,0.5)] shrink-0"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="h-8 w-8 rounded bg-slate-800 flex items-center justify-center text-[10px] text-slate-500 font-mono shrink-0">?</div>
                )}
                <span className="text-xs font-semibold tracking-wide text-slate-200">{selectedLeague}</span>
              </div>
              <ChevronDown className="h-4 w-4 text-slate-400" />
            </button>

            {leagueDropdownOpen && (
              <>
                <div
                  className="fixed inset-0 z-20"
                  onClick={() => setLeagueDropdownOpen(false)}
                />
                <div className="absolute left-0 right-0 mt-2 bg-tint-171024 border border-slate-700/80 rounded-xl shadow-2xl z-30 max-h-80 overflow-y-auto divide-y divide-slate-800/40 custom-scrollbar">
                  {leagues.map(({ name, id }) => {
                    const imgUrl = leagueImageUrl(id);
                    const isSelected = selectedLeague === name;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setSelectedLeague(name);
                          setLeagueDropdownOpen(false);
                          setStarted(true);
                        }}
                        className={`w-full text-left px-4 py-2 flex items-center gap-3 transition-colors ${isSelected
                          ? 'bg-purple-500/10 text-purple-400 font-bold'
                          : 'text-slate-300 hover:bg-slate-800/40 hover:text-white'
                          }`}
                      >
                        {imgUrl ? (
                          <img
                            src={imgUrl}
                            alt=""
                            className="h-9 w-9 object-contain filter drop-shadow-[0_1px_3px_rgba(0,0,0,0.4)] shrink-0"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className="h-9 w-9 rounded bg-slate-900 flex items-center justify-center text-[10px] text-slate-500 font-mono shrink-0">?</div>
                        )}
                        <span className="text-xs font-semibold tracking-wide">{name}</span>
                        {isSelected && <span className="ml-auto text-[10px] font-bold text-purple-500 uppercase tracking-widest">Active</span>}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* 2. Mining power */}
          <div>
            <label className="text-sm font-semibold text-slate-300 mb-1.5 block">Power</label>
            <div className="flex gap-2">
              <input
                type="number" min="0" step="any" value={power}
                onChange={e => { setPower(e.target.value); setStarted(true) }}
                placeholder="100"
                className="flex-1 min-w-0 bg-tint-0f0b17 border border-slate-700 rounded-xl text-sm text-white px-4 py-2.5 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 placeholder:text-slate-500"
              />
              <select value={unit} onChange={e => setUnit(e.target.value as PowerUnit)}
                className="bg-tint-0f0b17 border border-slate-700 rounded-xl text-sm text-white px-3 py-2.5 focus:outline-none focus:border-purple-500 w-[88px] shrink-0"
              >
                {POWER_UNITS.map(u => <option key={u} value={u} className="bg-tint-1a1328">{u}</option>)}
              </select>
            </div>
          </div>

          </>

          {/* 3. League network power */}
          {networkPower}
        </div>
        )}
        </>)}
      </Card>

      {/* ── Paste modal ── */}
      {/* drawn on the page body so the dark backdrop covers the whole screen (the window's transform would keep it inside) */}
      {createPortal(<AnimatePresence>
        {showPaste && (
          <div key="paste" className="fixed inset-0 z-[1000] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setShowPaste(false)} />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-lg bg-tint-1a1328 border border-slate-700/50 rounded-2xl shadow-2xl"
            >
              <div className="p-5 border-b border-slate-700/50 flex items-center justify-between">
                <div>
                  <h3 className="font-display font-semibold text-white">Paste League Stats</h3>
                  <p className="text-xs text-slate-400 mt-0.5">Copy all text from <a href="https://rollercoin.com/game/league" target="_blank" rel="noopener noreferrer" className="font-semibold text-purple-300 underline decoration-purple-400/50 underline-offset-2 hover:text-purple-200">RollerCoin&apos;s league page</a> and paste below</p>
                </div>
                <button onClick={() => setShowPaste(false)} className="text-slate-400 hover:text-white"><X className="h-5 w-5" /></button>
              </div>
              <div className="p-5 space-y-4">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm text-slate-400">Applying to:</span>
                  {leagueImageUrl(leagueByName.get(pasteLeagueTarget.toUpperCase())?.id) && (
                    <img src={leagueImageUrl(leagueByName.get(pasteLeagueTarget.toUpperCase())?.id)!} alt="" className="h-7 w-7 object-contain shrink-0" referrerPolicy="no-referrer" />
                  )}
                  {/* changeable, in case the right league wasn't picked (or found in the paste) */}
                  {/* a short list that scrolls (a plain dropdown listed all 22 leagues down the screen) */}
                  <div ref={pasteLeagueRef} className="relative">
                    <button type="button" onClick={() => setPasteLeagueOpen(o => !o)} aria-haspopup="listbox" aria-expanded={pasteLeagueOpen} aria-label="League these stats are for"
                      className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-tint-0f0b17 py-1 pl-2.5 pr-2 text-sm font-semibold text-purple-300 hover:border-slate-500">
                      {pasteLeagueTarget}<ChevronDown className={`h-4 w-4 transition ${pasteLeagueOpen ? 'rotate-180' : ''}`} />
                    </button>
                    {pasteLeagueOpen && (
                      <div role="listbox" className="absolute left-0 top-full z-50 mt-1 max-h-52 w-max min-w-full overflow-y-auto rounded-lg border border-slate-700 bg-tint-1a1328 p-1 shadow-2xl [scrollbar-width:thin]">
                        {leagues.map(l => (
                          <button key={l.name} type="button" role="option" aria-selected={l.name === pasteLeagueTarget}
                            ref={l.name === pasteLeagueTarget ? el => el?.scrollIntoView({ block: 'nearest' }) : undefined}
                            onClick={() => { setPasteLeagueChoice(l.name); setPasteLeagueOpen(false) }}
                            className={`flex w-full items-center gap-2 rounded px-2 py-1 text-left text-sm ${l.name === pasteLeagueTarget ? 'bg-purple-500/20 text-purple-200' : 'text-slate-200 hover:bg-white/[0.06]'}`}>
                            {leagueImageUrl(l.id) && <img src={leagueImageUrl(l.id)!} alt="" className="h-5 w-5 object-contain" referrerPolicy="no-referrer" />}{l.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  {!pasteLeagueChoice && pasteLeagueFound !== selectedLeague && <span className="text-[11px] text-slate-500">(the league on the page you copied)</span>}
                </div>
                <textarea
                  value={pasteText}
                  onChange={e => { setPasteText(e.target.value); setPasteErrors([]) }}
                  placeholder={'RST\n1%\nPower\n4.475 Zh/s\n...\nPer block\n81 RST\nBlock time\n00:00:00\n...'}
                  className="w-full bg-tint-0f0b17 border border-slate-700 rounded-xl text-xs text-white px-4 py-3 focus:outline-none focus:border-purple-500 resize-none h-52 placeholder:text-slate-600 font-mono"
                  autoFocus
                />
                {pasteErrors.length > 0 && (
                  <div className="px-3 py-2 rounded-lg bg-amber-900/20 border border-amber-700/30">
                    {pasteErrors.map((e, i) => <p key={i} className="text-xs text-amber-400">{e}</p>)}
                  </div>
                )}
                <div className="flex gap-2">
                  <Button className="flex-1" onClick={handleApplyPaste} disabled={!pasteText.trim()} icon={<CheckCircle className="h-4 w-4" />}>
                    Apply & Save
                  </Button>
                  <Button variant="ghost" onClick={() => { setShowPaste(false); setPasteText(''); setPasteErrors([]) }}>Cancel</Button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>, document.body)}

      {/* ── Settings icon modal ── */}
      {createPortal(<AnimatePresence>
        {showSettings && (
          <div key="settings" className="fixed inset-0 z-[1000] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setShowSettings(false)} />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-3xl bg-[#141721] border border-slate-700/50 rounded-2xl shadow-2xl max-h-[85dvh] flex flex-col"
            >
              <div className="p-5 border-b border-slate-700/50 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2">
                  <Settings className="h-5 w-5 text-purple-400" />
                  <h3 className="font-display font-semibold text-white font-sans">Calculator Options & Configurations</h3>
                </div>
                <button onClick={() => setShowSettings(false)} className="text-slate-400 hover:text-white">
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="overflow-y-auto flex-1 p-5 space-y-6">

                {/* 1. Preferred Price API */}
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-white block">Preferred Conversion Price API</label>
                  <p className="text-xs text-slate-400 font-sans">Choose which directory service API is prioritized first to convert mining rewards to USD.</p>
                  <div className="grid grid-cols-2 gap-2 max-w-sm">
                    {[
                      { key: 'binance', label: 'Binance' },
                      { key: 'coingecko', label: 'CoinGecko' },
                    ].map(api => (
                      <button
                        key={api.key}
                        onClick={() => handlePreferredApiChange(api.key)}
                        className={`px-3 py-2 text-xs font-semibold border rounded-xl transition-all ${preferredApi === api.key
                          ? 'bg-purple-500/15 border-purple-500/40 text-purple-400 font-bold'
                          : 'bg-slate-800/40 border-slate-700 text-slate-300 hover:text-white'
                          }`}
                      >
                        {api.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Currency the money amounts show in */}
                <div className="space-y-2 pt-4 border-t border-slate-800">
                  <label className="text-sm font-semibold text-white block">Currency</label>
                  <p className="text-xs text-slate-400 font-sans">Show money amounts in your own currency. Hover an amount to see it in US dollars too.</p>
                  <CurrencySelect value={money.code} onChange={setCurrency} />
                  {money.code !== 'USD' && (
                    <p className="text-[11px] text-slate-500">{money.rate ? `1 USD = ${formatFiat(money.rate, money.code)} (CoinGecko, updated hourly)` : 'Getting the exchange rate…'}</p>
                  )}
                </div>

                {/* 2. Choose what to put in the table */}
                <div className="space-y-4 pt-4 border-t border-slate-800">
                  <label className="text-sm font-semibold text-white block">Select Columns to Display</label>
                  <p className="text-xs text-slate-400">Choose what the table shows.</p>
                  <div className="flex flex-wrap gap-x-6 gap-y-2.5 bg-slate-900/40 p-4 rounded-xl border border-slate-800">
                    {[
                      { key: 'netPower', label: 'Network Power' },
                      { key: 'blockReward', label: 'Block Reward' },
                      { key: 'blockTime', label: 'Block Time' },
                      { key: 'perBlock', label: 'Per Block' },
                      { key: 'perDay', label: 'Daily' },
                      { key: 'perWeek', label: 'Weekly' },
                      { key: 'perMonth', label: 'Monthly' },
                      { key: 'perYear', label: 'Yearly' },
                      { key: 'perCustom', label: 'Custom Time Period' },
                    ].map(col => (
                      <label key={col.key} className="flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-300 hover:text-white select-none">
                        <input
                          type="checkbox"
                          checked={visibleCols.includes(col.key)}
                          onChange={() => toggleColumn(col.key)}
                          className="rounded border-slate-700 bg-tint-0f0b17 text-purple-400 focus:ring-0 h-4 w-4"
                        />
                        {col.label}
                      </label>
                    ))}
                  </div>

                  {visibleCols.includes('perCustom') && (
                    <div className="space-y-2 bg-slate-900/20 p-4 rounded-xl border border-slate-800/80">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-300">Custom period: <b className="text-white">{customLabel}</b></span>
                        <span className="text-[11px] text-slate-500">{customDays.toFixed(customDays < 1 ? 3 : 2)} days</span>
                      </div>
                      {periodParts.map((part, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          {idx > 0 && <Plus className="h-3.5 w-3.5 text-slate-500 shrink-0" />}
                          <input
                            type="number" min="0" step="any" value={part.value}
                            onChange={e => setPeriodParts(periodParts.map((p, k) => (k === idx ? { ...p, value: Math.max(0, parseFloat(e.target.value) || 0) } : p)))}
                            aria-label="Amount"
                            className="w-20 bg-tint-0f0b17 border border-slate-700 rounded-lg text-xs text-white px-2.5 py-1.5 focus:outline-none focus:border-purple-500"
                          />
                          <select
                            value={part.unit}
                            onChange={e => setPeriodParts(periodParts.map((p, k) => (k === idx ? { ...p, unit: e.target.value as PeriodUnit } : p)))}
                            aria-label="Unit"
                            className="bg-tint-0f0b17 border border-slate-700 rounded-lg text-xs text-white px-2.5 py-1.5 focus:outline-none focus:border-purple-500"
                          >
                            {PERIOD_UNITS.map(u => <option key={u.unit} value={u.unit} className="bg-tint-1a1328">{u.many[0].toUpperCase() + u.many.slice(1)}</option>)}
                          </select>
                          {periodParts.length > 1 && (
                            <button type="button" onClick={() => setPeriodParts(periodParts.filter((_, k) => k !== idx))} title="Remove"
                              className="p-1 rounded-md text-slate-500 hover:text-red-400 hover:bg-slate-800">
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          const used = new Set(periodParts.map(p => p.unit))
                          const next = PERIOD_UNITS.find(u => !used.has(u.unit))?.unit ?? 'hours'
                          setPeriodParts([...periodParts, { value: 1, unit: next }])
                        }}
                        className="flex items-center gap-1.5 text-xs text-purple-300 hover:text-purple-200"
                      >
                        <Plus className="h-3.5 w-3.5" />Add time (e.g. 5 days + 3 hours)
                      </button>
                    </div>
                  )}
                </div>

                {/* 3. Block reward + block time per coin (Auto = fetched, Manual = yours) */}
                <div className="space-y-3 pt-4 border-t border-slate-800">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div>
                      <label className="text-sm font-semibold text-white block">Block Reward &amp; Block Time</label>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {blockMode === 'auto' ? 'Using what was fetched from RollerCoin for ' + selectedLeague + '.' : 'Using your values. Empty or untouched fields keep the fetched value.'}
                      </p>
                    </div>
                    <div role="tablist" className="inline-flex gap-1 p-1 rounded-xl bg-slate-900/70 border border-slate-800">
                      {(['auto', 'manual'] as const).map(m => (
                        <button
                          key={m} type="button" role="tab" aria-selected={blockMode === m} onClick={() => setBlockMode(m)}
                          className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${blockMode === m ? 'bg-purple-500/20 text-white border border-purple-400/50' : 'text-slate-400 hover:text-white border border-transparent'}`}
                        >
                          {m === 'auto' ? 'Auto' : 'Manual'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="max-h-[40vh] overflow-y-auto border border-slate-800 rounded-xl bg-slate-900/30">
                    <table className="w-full">
                      <thead className="sticky top-0 bg-tint-16111f">
                        <tr className="border-b border-slate-800">
                          <th className="text-left py-2 px-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Currency</th>
                          <th className="text-right py-2 px-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Block Reward</th>
                          <th className="text-right py-2 px-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Block Time (s)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800">
                        {earnings.length === 0 && (
                          <tr><td colSpan={3} className="py-3 px-3 text-xs text-slate-500">No block data yet for {selectedLeague}.</td></tr>
                        )}
                        {earnings.map(row => {
                          const cfg = CURRENCY_CONFIG[row.currency]
                          const inputCls = 'w-28 bg-tint-0a0710 border border-slate-700 rounded-lg text-xs font-mono text-white px-2 py-1 text-right focus:outline-none focus:border-purple-500'
                          return (
                            <tr key={row.currency}>
                              <td className="py-2 px-3">
                                <div className="flex items-center gap-2">
                                  <img src={RC.currencyIcon(row.currency)} alt="" className="h-5 w-5" onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />
                                  <span className="text-xs font-bold text-white">{cfg.symbol}</span>
                                </div>
                              </td>
                              <td className="py-2 px-3 text-right">
                                {blockMode === 'auto'
                                  ? <span className="text-xs font-mono text-slate-300">{row.autoReward ?? '—'}</span>
                                  : <input type="number" step="any" min="0" value={overrides[row.currency]?.reward === null ? '' : overrides[row.currency]?.reward ?? row.autoReward ?? ''}
                                      onChange={e => handleOverrideChange(row.currency, 'reward', e.target.value)} className={inputCls} />}
                              </td>
                              <td className="py-2 px-3 text-right">
                                {blockMode === 'auto'
                                  ? <span className="text-xs font-mono text-slate-300">{row.autoBlockTime ?? '—'}</span>
                                  : <input type="number" step="1" min="1" value={overrides[row.currency]?.blockTime === null ? '' : overrides[row.currency]?.blockTime ?? row.autoBlockTime ?? ''}
                                      onChange={e => handleOverrideChange(row.currency, 'blockTime', e.target.value)} className={inputCls} />}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                  {blockMode === 'manual' && overrideCount > 0 && (
                    <button type="button" onClick={() => setOverrides({})} className="text-xs text-red-400 hover:text-red-300">
                      Reset to fetched values
                    </button>
                  )}
                </div>

              </div>

              <div className="p-4 border-t border-slate-700/50 bg-slate-950/20 flex justify-end shrink-0">
                <Button variant="primary" onClick={() => setShowSettings(false)}>Apply Configurations</Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>, document.body)}

      {/* ── Stale warning ── */}
      {priceData?.isStale && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-amber-900/20 border border-amber-700/30 text-amber-400 text-sm">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{priceData.source === 'fallback' ? 'Couldn\'t load coin prices right now, so dollar values show as 0. They\'ll update once prices load.' : 'Couldn\'t load the latest coin prices, so the last saved prices are shown.'}</span>
        </div>
      )}

      {/* between the two boxes: what the results box shows (the table or the withdrawal timer), and the Goal
          widget, as tabs like Achievements'; in a narrow window the row scrolls sideways */}
      {/* the tabs, always; before anything is entered (a username, a league, the power or a paste) they start on
          All Leagues, and the others say what to enter */}
      {(started || !isLoading) && (
      <div role="tablist" className="mx-auto flex w-max max-w-full gap-1.5 overflow-x-auto [scrollbar-width:thin]">
        {RESULT_TABS.map(([id, label, Icon]) => {
          const on = (started ? tab : preTab) === id
          return (
          <button key={id} type="button" role="tab" aria-selected={on} onClick={() => (started ? setTab(id) : setPreTab(id))}
            className={`inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border px-3 text-sm font-semibold transition ${on ? 'bg-purple-500/25 border-purple-400/60 text-white' : 'border-slate-700 text-slate-400 hover:text-white'}`}>
            <Icon className="h-4 w-4" />{label}
          </button>
          )
        })}
      </div>
      )}

      {/* before anything is entered: every league's rewards (picking one starts the calculator), or what to enter */}
      {!started && !isLoading && (preTab === 'leagues' ? (
        <Card padding="none">
          <AllLeagues rewards={rewards} prices={(priceData?.prices as unknown as Record<string, number>) ?? {}}
            leagueIds={new Map([...leagueByName].map(([k, l]) => [k, l.id]))} current=""
            onPick={league => { setSelectedLeague(league); setTab('earnings'); setStarted(true) }} />
        </Card>
      ) : (
        <Card>
          <div className="flex flex-col items-center gap-2 py-8 text-center">
            {(() => { const Icon = RESULT_TABS.find(t => t[0] === preTab)?.[2] ?? Calculator; return <Icon className="h-8 w-8 text-purple-300/70" /> })()}
            <p className="font-semibold text-white">Enter your power to see {RESULT_TABS.find(t => t[0] === preTab)?.[1]}</p>
            <p className="max-w-sm text-sm text-slate-400">Type your power above, or fetch your RollerCoin username, and this tab opens with your numbers.</p>
          </div>
        </Card>
      ))}

      {/* the results wait until something is entered */}
      {started && <>

      {/* ── Results (2nd Container) ── */}
      {isLoading ? (
        <div className="flex justify-center py-16"><Spinner size="lg" label="Loading block settings..." /></div>
      ) : settingsError && !live.data && !pasteApplied && !live.loading ? (
        <ErrorState title="Could not load block settings" message={live.error ?? settingsError} onRetry={() => { live.refresh(); refetchSettings() }} />
      ) : earnings.length === 0 ? (
        <Card>
          <p className="text-slate-400 py-4">
            {live.loading ? `Getting ${selectedLeague} stats from RollerCoin…` : `No block data found for ${selectedLeague}.`}
          </p>
        </Card>
      ) : (
        <Card padding="none">
          <div data-split-bounds className="p-4 border-b border-slate-700/50 flex items-center justify-between flex-wrap gap-4">
            {/* your league and power (not on All Leagues, which is about every league) */}
            <div className={`flex items-center gap-3 ${tab === 'leagues' ? 'hidden' : ''}`}>
              {selectedLeagueImage ? (
                <img
                  src={selectedLeagueImage}
                  alt=""
                  className="h-10 w-10 object-contain filter drop-shadow-[0_2px_5px_rgba(0,0,0,0.5)] shrink-0"
                  referrerPolicy="no-referrer"
                />
              ) : null}
              {/* the league's name, except when narrow (so the header stays one row); the screenshot always has it */}
              {!narrow && <h3 className="font-display font-semibold text-white">{selectedLeague}</h3>}
              <span className="text-sm font-mono text-purple-300">{powerText}</span>
            </div>

            {/* Header Toolbar containing: Binance/API indicator, Sort by USD toggle, Refresh button, settings icon button */}
            <div className={`ml-auto flex items-center ${tinyTable ? 'gap-0' : narrow ? 'gap-1' : 'gap-2.5'}`}>
              {priceData && (
                <div className={`flex items-center rounded-xl border border-slate-800 bg-tint-0f0b17 ${tinyTable ? 'gap-0.5 px-1 py-1' : 'gap-2 px-2.5 py-1.5'}`}>
                  <SourceBadge source={priceData.source} isStale={priceData.isStale} compact={tinyTable} />
                  <button onClick={() => fetchPrices(true)} disabled={pricesLoading} title="Refresh prices"
                    className="p-1 rounded-lg text-slate-400 hover:text-white disabled:opacity-50 transition-colors">
                    <RefreshCw className={`h-3.5 w-3.5 ${pricesLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              )}

              {/* Goal tab: put the Goal widget on the desktop (or take it off) */}
              {tab === 'goal' && (
                <button type="button" onClick={() => setGoalVisible(!goalVisible)} aria-pressed={goalVisible}
                  title={goalVisible ? 'Remove the Goal widget from the desktop' : 'Show the Goal widget on the desktop'}
                  className={`inline-flex items-center gap-1.5 h-8 rounded-lg border text-xs font-semibold transition ${narrow ? 'px-2' : 'px-3'} ${goalVisible ? 'border-fuchsia-400/60 bg-fuchsia-500/20 text-white' : 'border-slate-700 text-slate-400 hover:text-white hover:border-slate-500'}`}>
                  <Target className="h-4 w-4" />{!narrow && (goalVisible ? 'On desktop' : 'Desktop widget')}
                </button>
              )}


              {/* the earnings table's own tools: only on its tab */}
              {tab === 'earnings' && <>
              {/* Screenshot: copies the table as an image */}
              <button
                onClick={takeScreenshot}
                disabled={shotBusy || earnings.length === 0}
                className="relative p-1.5 text-slate-400 hover:text-white disabled:opacity-50 transition-colors"
                title={shotMsg ?? 'Copy as image'}
              >
                {shotMsg === 'Copied' ? <Check className="h-5 w-5 text-green-400" /> : <Camera className={`h-5 w-5 ${shotBusy ? 'animate-pulse' : ''}`} />}
                {shotMsg && shotMsg !== 'Copied' && (
                  <span className="absolute top-full right-0 mt-1 whitespace-nowrap text-[11px] text-red-400">{shotMsg}</span>
                )}
              </button>

              {/* Sort: highest USD / fastest to withdraw */}
              <SortMenu value={sortBy} onChange={setSortBy} />

              {/* Power split: every coin mined in this league, in-game coins too */}
              <PowerSplitMenu
                options={earnings.map(r => ({ currency: r.currency, symbol: CURRENCY_CONFIG[r.currency].symbol, icon: RC.currencyIcon(r.currency) }))}
                split={split} onChange={setSplit}
              />
              </>}

              {/* Settings icon button */}
              <button
                onClick={() => setShowSettings(true)}
                className="p-1.5 text-slate-400 hover:text-white transition-colors relative"
                title="Calculator Settings & Overrides"
              >
                <Settings className="h-5 w-5" />
                {overrideCount > 0 && (
                  <span className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-purple-500 text-white text-[9px] flex items-center justify-center font-bold font-mono">
                    {overrideCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {tab === 'leagues' ? (
            <AllLeagues rewards={rewards} prices={(priceData?.prices as unknown as Record<string, number>) ?? {}}
              leagueIds={new Map([...leagueByName].map(([k, l]) => [k, l.id]))} current={selectedLeague}
              onPick={league => { setSelectedLeague(league); setTab('earnings'); setStarted(true) }} />
          ) : tab === 'placement' ? (
            <LeagueComparison leagues={leagues} current={selectedLeague} powerGh={userPowerGh}
              prices={(priceData?.prices as unknown as Record<string, number>) ?? {}} rewards={rewards} times={times}
              minWithdrawals={MIN_WITHDRAWALS} onPick={league => { setSelectedLeague(league); setTab('earnings') }} />
          ) : tab === 'goal' ? (
            <WithdrawalTimer mode="goal" rows={earnings} realRates={realRates} owner={owner} fetched={fetchedAccount} prices={(priceData?.prices as unknown as Record<string, number>) ?? {}} />
          ) : tab === 'withdraw' ? (
            <WithdrawalTimer rows={earnings} realRates={realRates} owner={owner} fetched={fetchedAccount} prices={(priceData?.prices as unknown as Record<string, number>) ?? {}} />
          ) : (
          <div className="overflow-x-auto">
            {/* a narrow window: tighter columns, so the table fits without scrolling sideways */}
            <table className={`w-full ${tinyTable ? '[&_td]:px-1.5 [&_th]:px-1.5' : narrow ? '[&_td]:px-2 [&_th]:px-2' : ''}`}>
              <thead>
                <tr className="border-b border-slate-700/50">
                  <th className="text-left py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wide">Currency</th>

                  {visibleCols.includes('netPower') && <th className={`text-right py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wide ${show.sm ? '' : 'hidden'}`}>Network Power</th>}
                  {visibleCols.includes('blockReward') && <th className={`text-right py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wide ${show.md ? '' : 'hidden'}`}>Block Reward</th>}
                  {visibleCols.includes('blockTime') && <th className={`text-right py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wide ${show.sm ? '' : 'hidden'}`} title="How long a block takes (minutes:seconds)">Block Time</th>}

                  {colOn('perBlock') && (
                    <th className="text-right py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wide">{periodHead('perBlock', 'Per Block')}</th>
                  )}
                  {colOn('perDay') && (
                    <th className="text-right py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wide">{periodHead('perDay', 'Daily')}</th>
                  )}
                  {colOn('perWeek') && (
                    <th className={`text-right py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wide ${switching || show.sm ? '' : 'hidden'}`}>{periodHead('perWeek', 'Weekly')}</th>
                  )}
                  {colOn('perMonth') && (
                    <th className={`text-right py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wide ${switching || show.md ? '' : 'hidden'}`}>{periodHead('perMonth', 'Monthly')}</th>
                  )}
                  {colOn('perYear') && (
                    <th className={`text-right py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wide ${switching || show.lg ? '' : 'hidden'}`}>{periodHead('perYear', 'Yearly')}</th>
                  )}
                  {colOn('perCustom') && (
                    <th className="text-right py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wide">
                      {periodHead('perCustom', `Per ${customLabel}`)}
                    </th>
                  )}
                  <th className="text-right py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wide" title="Time to reach the minimum withdrawal from zero, at these earnings">{tinyTable ? 'Withdraw' : 'Withdraw in'}</th>
                </tr>
              </thead>
              <tbody>
                {earnings.map(row => {
                  const cfg = CURRENCY_CONFIG[row.currency]
                  // a coin in the split shows its network power after the move
                  const moved = Math.abs(row.netShown - row.netPowerGh) > 0
                  const { value: npVal, unit: npUnit } = ghToDisplay(row.netShown)
                  const was = ghToDisplay(row.netPowerGh)
                  const prices = priceData?.prices as unknown as Record<string, number> ?? {}
                  const usdPerDay = cfg.inGame ? null : (prices[row.currency] ?? 0) * row.perDay

                  const sr = row.splitRatio, splitDays = row.minWithdraw != null && row.perDay * sr > 0 ? row.minWithdraw / (row.perDay * sr) : null
                  const splitCell = (coin: number, usd: number | null, cls = '') => (
                    <td className={`py-2 px-4 text-right ${cls}`}>
                      <p className="text-sm text-indigo-200 font-mono">{formatCrypto(coin * sr, row.currency)}</p>
                      {usd != null && <p className="text-xs text-green-400/90 font-medium"><Money usd={usd * sr} /></p>}
                    </td>
                  )
                  return (
                    <React.Fragment key={row.currency}>
                    <tr
                      className={`border-b border-slate-700/30 hover:bg-slate-800/30 transition-colors ${row.role === 'to' ? 'bg-indigo-500/10' : row.hasOverride ? 'bg-purple-900/5' : row.fromPaste ? 'bg-green-900/5' : ''}`}
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <img src={RC.currencyIcon(row.currency)} alt="" className="h-5 w-5 shrink-0" onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />
                          {narrow ? (
                            // narrow: the price (and the network power, when its column is hidden) under the coin
                            <div className="min-w-0 leading-tight">
                              <span className="block text-sm font-medium text-white" title={cfg.label}>{cfg.symbol}</span>
                              <span className="block text-[11px]"><CoinPrice coin={row.currency} /></span>
                              {!show.sm && visibleCols.includes('netPower') && <span className="block whitespace-nowrap font-mono text-[10px] text-slate-500">{npVal.toFixed(3)} {npUnit}</span>}
                            </div>
                          ) : <>
                          <span className="w-12 shrink-0 text-sm font-medium text-white" title={cfg.label}>{cfg.symbol}</span>
                          <CoinPrice coin={row.currency} />
                          </>}
                          {row.hasOverride && <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-400 border border-purple-500/30">Override</span>}
                          {cfg.inGame && !narrow && <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-400 border border-purple-500/30 hidden sm:inline">In-Game</span>}
                        </div>
                      </td>

                      {visibleCols.includes('netPower') && (
                        <td className={`py-3 px-4 text-right ${show.sm ? '' : 'hidden'}`}>
                          <span className={`text-sm font-mono ${moved ? (row.role === 'to' ? 'text-indigo-300' : 'text-red-300') : 'text-slate-300'}`}
                            title={moved ? `${was.value.toFixed(3)} ${was.unit} before the split` : undefined}>{npVal.toFixed(3)} {npUnit}</span>
                          {moved && <span className="block font-mono text-[10px] text-slate-500 line-through">{was.value.toFixed(3)} {was.unit}</span>}
                        </td>
                      )}
                      {visibleCols.includes('blockReward') && (
                        <td className={`py-3 px-4 text-right ${show.md ? '' : 'hidden'}`}>
                          <span className="text-sm font-mono text-slate-300">{formatCrypto(row.reward, row.currency)}</span>
                        </td>
                      )}
                      {visibleCols.includes('blockTime') && (
                        <td className={`py-3 px-4 text-right ${show.sm ? '' : 'hidden'}`}>
                          <span className="text-sm font-mono text-slate-300" title={`${Math.round(row.blockTime)} seconds`}>{clock(row.blockTime)}</span>
                        </td>
                      )}

                      {colOn('perBlock') && (
                        <td className="py-3 px-4 text-right">
                          <p className="text-sm text-slate-300 font-mono">{formatCrypto(row.perBlock, row.currency)}</p>
                          {usdPerDay != null && <p className="text-xs text-green-400 font-medium"><Money usd={(prices[row.currency] ?? 0) * row.perBlock} /></p>}
                        </td>
                      )}

                      {colOn('perDay') && (
                        <td className="py-3 px-4 text-right">
                          <p className="text-sm text-slate-300 font-mono">{formatCrypto(row.perDay, row.currency)}</p>
                          {usdPerDay != null && <p className="text-xs text-green-400 font-medium"><Money usd={usdPerDay} /></p>}
                        </td>
                      )}

                      {colOn('perWeek') && (
                        <td className={`py-3 px-4 text-right ${switching || show.sm ? '' : 'hidden'}`}>
                          <p className="text-sm text-slate-300 font-mono">{formatCrypto(row.perWeek, row.currency)}</p>
                          {usdPerDay != null && <p className="text-xs text-green-400 font-medium"><Money usd={usdPerDay * 7} /></p>}
                        </td>
                      )}

                      {colOn('perMonth') && (
                        <td className={`py-3 px-4 text-right ${switching || show.md ? '' : 'hidden'}`}>
                          <p className="text-sm text-slate-300 font-mono">{formatCrypto(row.perMonth, row.currency)}</p>
                          {usdPerDay != null && <p className="text-xs text-green-400 font-medium"><Money usd={usdPerDay * 30} /></p>}
                        </td>
                      )}

                      {colOn('perYear') && (
                        <td className={`py-3 px-4 text-right ${switching || show.lg ? '' : 'hidden'}`}>
                          <p className="text-sm text-slate-300 font-mono">{formatCrypto(row.perYear, row.currency)}</p>
                          {usdPerDay != null && <p className="text-xs text-green-400 font-medium"><Money usd={usdPerDay * 365} /></p>}
                        </td>
                      )}

                      {colOn('perCustom') && (
                        <td className="py-3 px-4 text-right">
                          <p className="text-sm text-slate-300 font-mono">{formatCrypto(row.perCustom, row.currency)}</p>
                          {usdPerDay != null && (
                            <p className="text-xs text-green-400 font-medium">
                              <Money usd={usdPerDay * customDays} />
                            </p>
                          )}
                        </td>
                      )}

                      <td className="py-3 px-4 text-right">
                        {row.withdrawDays != null ? (
                          <div title={`Minimum withdrawal ${row.minWithdraw} ${cfg.symbol}${row.withdrawDays <= 36500 ? ` · around ${new Date(Date.now() + row.withdrawDays * 86400000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}` : ' · more than 100 years at this power'}`}>
                            <p className="text-sm font-mono text-slate-300">{formatEta(row.withdrawDays)}</p>
                            <p className="text-xs text-slate-500">{etaDate(row.withdrawDays)}</p>
                          </div>
                        ) : <span className="text-sm text-slate-600">—</span>}
                      </td>
                    </tr>
                    {/* checking your split: a second row for your part of this coin */}
                    {row.splitPct != null && (
                      <tr className="border-b border-slate-700/30 bg-indigo-500/10">
                        <td className="py-2 px-4">
                          <span className="flex items-center gap-1.5 pl-7 text-xs font-semibold text-indigo-300" title={`What you earn with ${+row.splitPct.toFixed(1)}% of your power on ${cfg.symbol}`}>
                            ↳ {+row.splitPct.toFixed(1)}% of your power
                          </span>
                        </td>
                        {visibleCols.includes('netPower') && <td className={`py-2 px-4 ${show.sm ? '' : 'hidden'}`} />}
                        {visibleCols.includes('blockReward') && <td className={`py-2 px-4 ${show.md ? '' : 'hidden'}`} />}
                        {visibleCols.includes('blockTime') && <td className={`py-2 px-4 ${show.sm ? '' : 'hidden'}`} />}
                        {colOn('perBlock') && splitCell(row.perBlock, usdPerDay != null ? (prices[row.currency] ?? 0) * row.perBlock : null)}
                        {colOn('perDay') && splitCell(row.perDay, usdPerDay)}
                        {colOn('perWeek') && splitCell(row.perWeek, usdPerDay != null ? usdPerDay * 7 : null, switching || show.sm ? '' : 'hidden')}
                        {colOn('perMonth') && splitCell(row.perMonth, usdPerDay != null ? usdPerDay * 30 : null, switching || show.md ? '' : 'hidden')}
                        {colOn('perYear') && splitCell(row.perYear, usdPerDay != null ? usdPerDay * 365 : null, switching || show.lg ? '' : 'hidden')}
                        {colOn('perCustom') && splitCell(row.perCustom, usdPerDay != null ? usdPerDay * customDays : null)}
                        <td className="py-2 px-4 text-right">
                          {splitDays != null ? (
                            <div>
                              <p className="text-sm font-mono text-indigo-200">{formatEta(splitDays)}</p>
                              <p className="text-xs text-slate-500">{etaDate(splitDays)}</p>
                            </div>
                          ) : <span className="text-sm text-slate-600">—</span>}
                        </td>
                      </tr>
                    )}
                    </React.Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
          )}
          {/* the split's total, so the difference shows even when each row only moves a little */}
          {splitOn && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-700/50 px-4 py-3 text-sm">
              <span className="font-semibold text-indigo-300">With this split</span>
              {/* only "Currently Mining": what your split earns now (the rows above show each coin's part) */}
              {splitCheckOnly ? <span className="text-slate-300">Your split earns <b className="text-white"><Money usd={splitNowUsd} /></b>/day</span> : <>
              <span className="text-slate-300">Moved power earns <b className="text-white"><Money usd={splitUsd} /></b>/day</span>
              {splitNowUsd > 0 && <span className="text-slate-400">Now it earns <b className="text-slate-200"><Money usd={splitNowUsd} /></b>/day</span>}
              </>}
              {!splitCheckOnly && splitNowUsd > 0 && (
                <span className={`rounded-md px-1.5 py-0.5 text-xs font-semibold ${splitUsd >= splitNowUsd ? 'bg-emerald-500/15 text-emerald-300' : 'bg-red-500/15 text-red-300'}`}>
                  {splitUsd >= splitNowUsd ? '+' : '−'}<Money usd={Math.abs(splitUsd - splitNowUsd)} />/day
                </span>
              )}
            </div>
          )}

        </Card>
      )}
      </>}

      {/* on the page body: the window has a transform, which would keep a fixed overlay inside the window.
          (the portal goes outside AnimatePresence, which only keeps plain elements and would drop a portal) */}
      {createPortal(<AnimatePresence>
        {blockNotice && calculatorInFront && (
          <div key="block-notice" className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/75 p-3 sm:p-5" role="presentation">
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="block-update-title"
              className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-tint-171225 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-4 border-b border-slate-700/70 px-5 py-4">
                <div className="flex items-center gap-3">
                  <div className="rounded-xl bg-purple-500/15 p-2 text-purple-300">
                    <BarChart3 className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 id="block-update-title" className="font-display text-lg font-semibold text-white">
                      {blockNotice.error ? 'Block reward check failed' : 'Block Reward Change'}
                    </h2>
                    {blockNotice.syncedAt && (
                      <p className="mt-0.5 text-xs text-slate-400">
                        {blockNotice.source === 'live' ? 'Live update' : 'Daily update'} · {new Date(blockNotice.syncedAt).toLocaleString()}
                      </p>
                    )}
                  </div>
                </div>
                <button type="button" onClick={() => setBlockNotice(null)} aria-label="Close reward changes"
                  className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white">
                  <X className="h-5 w-5" />
                </button>
              </div>

              {blockNotice.error ? (
                <div className="p-5">
                  <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
                    {blockNotice.error}
                  </p>
                  <div className="mt-4 flex justify-end">
                    <Button onClick={() => setBlockNotice(null)}>Close</Button>
                  </div>
                </div>
              ) : (
                <div className="overflow-y-auto p-4 sm:p-5">
              {blockNotice.sheetPushErrors && blockNotice.sheetPushErrors.length > 0 && (
                <p className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
                  Supabase updated, but these Google Sheets could not be updated: {blockNotice.sheetPushErrors.join(', ')}.
                </p>
              )}
              {blockNotice.failedLeagues && blockNotice.failedLeagues.length > 0 && (
                <p className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
                  Some leagues could not be fully fetched: {blockNotice.failedLeagues.map(item => item.league).join(', ')}.
                  Their previous saved values were kept, and the sheets were not overwritten with a partial update.
                </p>
              )}
                  {(() => {
                    const byLeague = blockNotice.changes.reduce<Record<string, BlockRewardChange[]>>((groups, change) => {
                      groups[change.league] ??= []
                      groups[change.league].push(change)
                      return groups
                    }, {})
                    const changedLeagues = [...leagues].reverse().map(league => league.name).filter(league => byLeague[league])

                    return (
                      <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2">
                        {changedLeagues.map((league, i) => {
                          const image = leagueImageUrl(leagueByName.get(league.toUpperCase())?.id)
                          // in two columns, the league beside it folds and opens with it
                          const toggle = (e: React.MouseEvent) => {
                            e.preventDefault()
                            const twoCols = window.matchMedia('(min-width: 768px)').matches
                            const partner = twoCols ? changedLeagues[i % 2 ? i - 1 : i + 1] : undefined
                            setFoldedLeagues(prev => {
                              const next = new Set(prev), fold = !prev.has(league)
                              for (const l of [league, partner]) if (l) { if (fold) next.add(l); else next.delete(l) }
                              return next
                            })
                          }
                          return (
                            <details key={league} open={!foldedLeagues.has(league)} className="group overflow-hidden rounded-xl border border-slate-700/80 bg-tint-100d18">
                              <summary onClick={toggle} className="flex cursor-pointer list-none items-center gap-2.5 px-3.5 py-3 hover:bg-slate-800/40">
                                {image && <img src={image} alt="" className="h-7 w-7 object-contain" />}
                                <span className="flex-1 text-sm font-semibold text-white">{league}</span>
                                <ChevronDown className="h-4 w-4 text-slate-400 transition-transform group-open:rotate-180" />
                              </summary>
                              <div className="space-y-2 border-t border-slate-800 px-3 py-3">
                                {byLeague[league].map((change, index) => {
                                  const percentage = change.previous === 0
                                    ? null
                                    : ((change.next - change.previous) / Math.abs(change.previous)) * 100
                                  const isIncrease = percentage != null && percentage >= 0
                                  const cfg = CURRENCY_CONFIG[change.currency]
                                  return (
                                    <div key={`${change.currency}-${index}`} className="flex items-center gap-2 rounded-lg bg-slate-800/45 px-2.5 py-2">
                                      <img
                                        src={RC.currencyIcon(change.currency)}
                                        alt=""
                                        className="h-5 w-5 shrink-0 object-contain"
                                        onError={event => { event.currentTarget.style.display = 'none' }}
                                      />
                                    <span className="w-10 shrink-0 text-xs font-semibold text-slate-300">{cfg?.symbol ?? change.currency.toUpperCase()}</span>
                                    <span className="min-w-0 flex-1 break-all text-right font-mono text-xs text-slate-400 line-through">
                                      {exactAmount(change.previous)}
                                    </span>
                                    <span className="text-xs text-purple-300">→</span>
                                    <span className="min-w-0 flex-1 break-all font-mono text-xs font-semibold text-white">
                                      {exactAmount(change.next)}
                                    </span>
                                    <span className={`shrink-0 rounded-md px-1.5 py-1 text-[10px] font-semibold ${
                                      percentage == null
                                        ? 'bg-slate-700 text-slate-300'
                                        : isIncrease
                                          ? 'bg-emerald-500/15 text-emerald-300'
                                          : 'bg-red-500/15 text-red-300'
                                    }`}>
                                      {percentage == null ? 'NEW' : `${isIncrease ? '+' : ''}${percentage.toFixed(2)}%`}
                                    </span>
                                    </div>
                                  )
                                })}
                              </div>
                            </details>
                          )
                        })}
                      </div>
                    )
                  })()}
                  <div className="mt-4 flex justify-end">
                    <Button onClick={() => setBlockNotice(null)}>Close</Button>
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>, document.body)}

    </div>
  )
}

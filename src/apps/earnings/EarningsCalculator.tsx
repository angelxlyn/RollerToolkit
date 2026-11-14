import React, { useState, useEffect, useCallback } from 'react'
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
  DollarSign,
  ClipboardPaste,
  CheckCircle,
  X,
  History,
  Clock,
  Settings
} from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { Spinner } from '../../components/ui/Spinner'
import { ErrorState } from '../../components/ui/ErrorState'
import { UsernameFetch } from '../../components/UsernameFetch'
import { useRcLeague } from '../../lib/rcLeague'
import type { RcUserLookup } from '../../lib/rcProfile'
import { useBlockSettings } from '../../hooks/useBlockSettings'
import { usePrices } from '../../hooks/usePrices'
import { LEAGUES, LEAGUE_IMAGES, CURRENCY_CONFIG, League, LEAGUE_RANGES } from '../../constants'
import { formatCrypto, formatUSD, RC } from '../../lib/utils'
import type { CurrencyKey } from '../../types'

// ── Types ─────────────────────────────────────
type PowerUnit = 'Gh/s' | 'Th/s' | 'Ph/s' | 'Eh/s' | 'Zh/s'
const POWER_UNITS: PowerUnit[] = ['Gh/s', 'Th/s', 'Ph/s', 'Eh/s', 'Zh/s']

const CURRENCY_ORDER: CurrencyKey[] = [
  'rlt', 'rst', 'btc', 'ltc', 'bnb', 'pol', 'xrp', 'doge', 'eth', 'trx', 'sol', 'algo', 'hmt', 'usdt',
]

// League minimums come from the shared league table (constants/LEAGUE_RANGES)
const LEAGUE_MIN_POWER_GH: Record<string, number> = Object.fromEntries(
  LEAGUE_RANGES.map(l => [l.name.toUpperCase(), l.minGh]),
)

const MIN_WITHDRAWALS: Partial<Record<CurrencyKey, number | null>> = {
  btc: 0.00085, ltc: 5, bnb: 0.06, pol: 300, xrp: 40,
  doge: 220, eth: 0.014, trx: 300, sol: 0.6, algo: null, usdt: null,
}

interface PastedCurrencyData {
  networkPowerGh: number
  perBlock: number
}

interface PasteHistoryEntry {
  id: string
  league: string
  timestamp: number
  data: Record<string, PastedCurrencyData>
  count: number
}

const LS_PASTE_HISTORY = 'roller_toolkit_paste_history'
const MAX_HISTORY = 20

// ── Power helpers ─────────────────────────────
function toGh(value: number, unit: PowerUnit): number {
  switch (unit) {
    case 'Th/s': return value * 1_000
    case 'Ph/s': return value * 1_000_000
    case 'Eh/s': return value * 1_000_000_000
    case 'Zh/s': return value * 1_000_000_000_000
    default: return value
  }
}

function ghToDisplay(gh: number): { value: number; unit: PowerUnit } {
  if (gh >= 1e12) return { value: gh / 1e12, unit: 'Zh/s' }
  if (gh >= 1e9) return { value: gh / 1e9, unit: 'Eh/s' }
  if (gh >= 1e6) return { value: gh / 1e6, unit: 'Ph/s' }
  if (gh >= 1_000) return { value: gh / 1_000, unit: 'Th/s' }
  return { value: gh, unit: 'Gh/s' }
}

function parseUnitToGh(value: number, unitStr: string): number {
  const u = unitStr.toLowerCase()
  if (u.includes('zh')) return value * 1e12
  if (u.includes('eh')) return value * 1e9
  if (u.includes('ph')) return value * 1e6
  if (u.includes('th')) return value * 1_000
  return value
}

// ── Paste parser ──────────────────────────────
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
        const m = lines[j].match(/power\s*:?\s*([\d,]+\.?\d*)\s*(Zh|Eh|Ph|Th|Gh)\/s/i)
        if (m) {
          networkPowerGh = parseUnitToGh(parseFloat(m[1].replace(/,/g, '')), m[2])
        } else if (j + 1 < lines.length) {
          // Try matching next line
          const mNext = lines[j + 1].trim().match(/^([\d,]+\.?\d*)\s*(Zh|Eh|Ph|Th|Gh)\/s/i)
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

// ── History helpers ───────────────────────────
function loadHistory(): PasteHistoryEntry[] {
  try { return JSON.parse(localStorage.getItem(LS_PASTE_HISTORY) ?? '[]') } catch { return [] }
}
function saveHistory(e: PasteHistoryEntry[]) {
  try { localStorage.setItem(LS_PASTE_HISTORY, JSON.stringify(e.slice(0, MAX_HISTORY))) } catch { /* storage full or unavailable */ }
}
function formatTs(ts: number) {
  return new Date(ts).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

// ── Source badge ──────────────────────────────
function SourceBadge({ source, isStale }: { source: string; isStale: boolean }) {
  const colors: Record<string, string> = {
    binance: 'text-yellow-400 border-yellow-700/50 bg-yellow-900/20',
    coingecko: 'text-green-400 border-green-700/50 bg-green-900/20',
    coincap: 'text-blue-400 border-blue-700/50 bg-blue-900/20',
    cached: 'text-slate-400 border-slate-600 bg-slate-800',
    fallback: 'text-red-400 border-red-700/50 bg-red-900/20',
  }
  return (
    <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium ${colors[source] ?? colors.fallback}`}>
      {isStale ? <WifiOff className="h-3 w-3" /> : <Wifi className="h-3 w-3" />}
      {isStale ? 'Stale' : source.charAt(0).toUpperCase() + source.slice(1)}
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
    <div className="bg-[#1a1328] border border-slate-700/50 rounded-2xl overflow-hidden shadow-[0_4px_24px_rgba(0,0,0,0.4)]">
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

// ── History panel ─────────────────────────────
function HistoryPanel({ history, onApply, onClose }: {
  history: PasteHistoryEntry[]
  onApply: (e: PasteHistoryEntry) => void
  onClose: () => void
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="relative w-full max-w-2xl bg-[#1a1328] border border-slate-700/50 rounded-2xl shadow-2xl max-h-[80vh] flex flex-col"
      >
        <div className="p-5 border-b border-slate-700/50 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-blue-400" />
            <h3 className="font-display font-semibold text-white">Paste History per League</h3>
            <span className="text-xs text-slate-500">{history.length} leagues saved</span>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white"><X className="h-5 w-5" /></button>
        </div>

        <div className="overflow-y-auto flex-1">
          {history.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <History className="h-10 w-10 text-slate-600" />
              <p className="text-slate-400 text-sm">No history yet. Paste league stats to start tracking.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-700/30">
              {history.map((entry, idx) => (
                <div key={entry.id} className="p-4 hover:bg-slate-800/20 transition-colors">
                  <div className="flex items-start justify-between gap-3 flex-wrap sm:flex-nowrap">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-2">
                        {idx === 0 && <span className="text-[10px] px-1.5 py-0.5 rounded bg-green-500/20 text-green-400 border border-green-500/30">Latest</span>}
                        <span className="text-sm font-semibold text-white">{entry.league}</span>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-400 border border-blue-500/30">{entry.count} currencies</span>
                        <div className="flex items-center gap-1 text-xs text-slate-500">
                          <Clock className="h-3 w-3" />
                          Last pasted: {formatTs(entry.timestamp)}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {Object.entries(entry.data).slice(0, 6).map(([c, d]) => {
                          const cfg = CURRENCY_CONFIG[c as CurrencyKey]
                          const { value, unit } = ghToDisplay(d.networkPowerGh)
                          return (
                            <div key={c} className="flex items-center gap-1.5 text-xs bg-slate-800/50 rounded-lg px-2 py-1">
                              <img src={RC.currencyIcon(c)} alt="" className="h-3.5 w-3.5" onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />
                              <span className="text-slate-300 font-medium">{cfg?.symbol ?? c.toUpperCase()}</span>
                              <span className="text-slate-500 truncate">{value.toFixed(2)} {unit}</span>
                            </div>
                          )
                        })}
                        {Object.keys(entry.data).length > 6 && (
                          <span className="text-xs text-slate-500 px-2 py-1">+{Object.keys(entry.data).length - 6} more</span>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-col gap-1.5 shrink-0 justify-center">
                      <Button size="sm" onClick={() => { onApply(entry); onClose() }} icon={<CheckCircle className="h-3.5 w-3.5" />}>Apply Block Stats</Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </motion.div>
    </div>
  )
}

// ── Main page ─────────────────────────────────
export default function EarningsCalculator() {
  const { rewards, times, loading: settingsLoading, error: settingsError, refetch: refetchSettings } = useBlockSettings()
  const { priceData, loading: pricesLoading, fetchPrices } = usePrices()

  const [power, setPower] = useState<string>('100')
  const [unit, setUnit] = useState<PowerUnit>('Gh/s')
  const [selectedLeague, setSelectedLeague] = useState<string>('BRONZE I')
  const [leagueDropdownOpen, setLeagueDropdownOpen] = useState(false)
  // League stats (network power, reward per block, block time) straight from RollerCoin
  const live = useRcLeague(selectedLeague)

  const [showPaste, setShowPaste] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [pasteText, setPasteText] = useState('')
  const [pasteResult, setPasteResult] = useState<Record<string, PastedCurrencyData>>({})
  const [pasteCount, setPasteCount] = useState(0)
  const [pasteErrors, setPasteErrors] = useState<string[]>([])
  const [pasteApplied, setPasteApplied] = useState(false)
  const [pasteLeague, setPasteLeague] = useState('')
  const [pasteTime, setPasteTime] = useState<number | null>(null)

  const [history, setHistory] = useState<PasteHistoryEntry[]>(() => loadHistory())

  // Ref to skip clearing paste when league is changed by a paste apply
  const skipPasteClearRef = React.useRef(false)

  // Username lookup: set league + current power from the player's public profile
  const applyProfile = (data: RcUserLookup) => {
    const title = data.profile.leagueTitle?.toUpperCase()
    if (title && (LEAGUES as readonly string[]).includes(title) && title !== selectedLeague) {
      skipPasteClearRef.current = true // keep our power instead of the league's minimum
      setSelectedLeague(title)
    }
    const { value, unit: u } = ghToDisplay(data.power.current_power)
    setPower(value % 1 === 0 ? String(value) : value.toFixed(3))
    setUnit(u)
  }

  const [overrides, setOverrides] = useState<Partial<Record<CurrencyKey, { reward?: number; blockTime?: number }>>>({})

  // Preferred API selection
  const [preferredApi, setPreferredApi] = useState<string>(() => {
    const saved = localStorage.getItem('roller_toolkit_preferred_api')
    return (saved && saved !== 'auto' && saved !== 'coincap') ? saved : 'binance'
  })

  // Columns visibility selection settings
  const [visibleCols, setVisibleCols] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('roller_toolkit_visible_cols')
      return saved ? JSON.parse(saved) : ["perBlock", "perDay", "perWeek", "perMonth"]
    } catch {
      return ["perBlock", "perDay", "perWeek", "perMonth"]
    }
  })

  // Custom period selection settings
  const [customPeriodValue, setCustomPeriodValue] = useState<number>(() => {
    const saved = localStorage.getItem('roller_toolkit_custom_period_val')
    return saved ? parseFloat(saved) : 12
  })
  const [customPeriodUnit, setCustomPeriodUnit] = useState<'hours' | 'days' | 'weeks' | 'months'>(() => {
    return (localStorage.getItem('roller_toolkit_custom_period_unit') as any) || 'hours'
  })

  // Active currencies selection settings
  const [visibleCurrencies, setVisibleCurrencies] = useState<CurrencyKey[]>(() => {
    try {
      const saved = localStorage.getItem('roller_toolkit_visible_currencies')
      return saved ? JSON.parse(saved) : [...CURRENCY_ORDER]
    } catch {
      return [...CURRENCY_ORDER]
    }
  })

  // Sort currencies by highest USD value of earnings
  const [sortByUsd, setSortByUsd] = useState<boolean>(() => {
    return localStorage.getItem('roller_toolkit_sort_by_usd') === 'true'
  })

  const handleToggleSortByUsd = () => {
    const next = !sortByUsd
    setSortByUsd(next)
    localStorage.setItem('roller_toolkit_sort_by_usd', String(next))
  }

  // Fetch prices on mount — don't block rendering on this
  useEffect(() => { fetchPrices() }, [fetchPrices])

  // Auto-fill power when league changes
  useEffect(() => {
    // Skip clearing paste if the league change was triggered by a paste/history apply
    if (skipPasteClearRef.current) {
      skipPasteClearRef.current = false
      return
    }
    const minGh = LEAGUE_MIN_POWER_GH[selectedLeague] ?? 0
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
  }, [selectedLeague])

  const handleApplyPaste = () => {
    const { parsed, count, errors } = parsePaste(pasteText)
    setPasteErrors(errors)
    if (count === 0) {
      setPasteErrors(['No currencies detected. Make sure you copied the full league stats text from RollerCoin.'])
      return
    }

    // Attempt to detect league from paste text to auto-select it
    const textUpper = pasteText.toUpperCase()
    let detectedLeague = selectedLeague
    for (const l of LEAGUES) {
      if (textUpper.includes(l)) {
        detectedLeague = l
        break
      }
    }

    skipPasteClearRef.current = true   // prevent useEffect from resetting overrides/paste
    setSelectedLeague(detectedLeague)

    setPasteResult(parsed)
    setPasteCount(count)
    setPasteApplied(true)
    setPasteLeague(detectedLeague)
    setPasteTime(Date.now())

    const entry: PasteHistoryEntry = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2)}`,
      league: detectedLeague,
      timestamp: Date.now(),
      data: parsed,
      count,
    }

    // Maintain last pasted power per league
    const filteredHistory = history.filter(h => h.league !== detectedLeague)
    const updated = [entry, ...filteredHistory].slice(0, MAX_HISTORY)
    setHistory(updated)
    saveHistory(updated)

    setPasteText('')
    setShowPaste(false)
  }

  const handleApplyHistoryEntry = (entry: PasteHistoryEntry) => {
    skipPasteClearRef.current = true   // prevent useEffect from clearing paste
    setSelectedLeague(entry.league)
    setPasteResult(entry.data)
    setPasteCount(entry.count)
    setPasteApplied(true)
    setPasteLeague(entry.league)
    setPasteTime(entry.timestamp)
    setPasteErrors([])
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
    localStorage.setItem('roller_toolkit_preferred_api', val)
    fetchPrices(true)  // true forces fresh live api download
  }

  const toggleColumn = (col: string) => {
    const updated = visibleCols.includes(col)
      ? visibleCols.filter(c => c !== col)
      : [...visibleCols, col]
    setVisibleCols(updated)
    localStorage.setItem('roller_toolkit_visible_cols', JSON.stringify(updated))
  }

  const toggleCurrency = (cur: CurrencyKey) => {
    const updated = visibleCurrencies.includes(cur)
      ? visibleCurrencies.filter(c => c !== cur)
      : [...visibleCurrencies, cur]
    setVisibleCurrencies(updated)
    localStorage.setItem('roller_toolkit_visible_currencies', JSON.stringify(updated))
  }

  const rewardRow = rewards.find(r => r.league === selectedLeague)
  const timeRow = times.find(t => t.league === selectedLeague)
  const userPowerGh = toGh(parseFloat(power || '0') || 0, unit)

  const getCustomMultiplier = (val: number, u: 'hours' | 'days' | 'weeks' | 'months'): number => {
    switch (u) {
      case 'hours': return val / 24
      case 'days': return val
      case 'weeks': return val * 7
      case 'months': return val * 30
      default: return val
    }
  }

  // ── Build earnings rows ──
  const earnings = (() => {
    const prices = priceData?.prices as unknown as Record<string, number> ?? {}
    const rows = []

    for (const currency of CURRENCY_ORDER) {
      // Filter out disabled currencies (choose what to show in table)
      if (!visibleCurrencies.includes(currency)) continue

      // Priority: your override > pasted stats > RollerCoin (live) > saved database values
      const dbReward = (rewardRow?.[currency] as number | null | undefined) ?? null
      const dbBlockTime = (timeRow?.[currency] as number | null | undefined) ?? null
      const pasted = pasteResult[currency]
      const fromRc = live.data?.currencies[currency]
      // with RollerCoin data, a currency it doesn't list isn't mined in this league
      if (live.data && !fromRc && !pasted) continue
      const reward = overrides[currency]?.reward ?? pasted?.perBlock ?? fromRc?.perBlock ?? dbReward
      const blockTime = overrides[currency]?.blockTime ?? fromRc?.blockTimeSec ?? dbBlockTime
      if (reward == null || blockTime == null || !(blockTime > 0)) continue
      const netPowerGh = pasted?.networkPowerGh ?? fromRc?.networkPowerGh ?? 0

      const share = netPowerGh > 0 ? userPowerGh / netPowerGh : 0
      const blocksPerDay = 86400 / blockTime
      const perBlock = share * reward
      const perDay = perBlock * blocksPerDay
      const perWeek = perDay * 7
      const perMonth = perDay * 30
      const perYear = perDay * 365

      const customMultiplier = getCustomMultiplier(customPeriodValue, customPeriodUnit)
      const perCustom = perDay * customMultiplier

      const cfg = CURRENCY_CONFIG[currency]
      const usdPerDay = cfg.inGame ? null : (prices[currency] ?? 0) * perDay

      rows.push({
        currency, reward, blockTime, netPowerGh,
        perBlock, perDay, perWeek, perMonth, perYear, perCustom, usdPerDay,
        fromPaste: !!pasted, fromLive: !pasted && !!fromRc, hasOverride: !!overrides[currency],
      })
    }

    if (sortByUsd) {
      rows.sort((a, b) => {
        const valA = a.usdPerDay ?? 0
        const valB = b.usdPerDay ?? 0
        return valB - valA
      })
    }

    return rows
  })()

  const overrideCount = Object.keys(overrides).length
  const isLoading = settingsLoading && !live.data && !live.loading
  const marketCurrencies: CurrencyKey[] = ['btc', 'ltc', 'bnb', 'pol', 'xrp', 'doge', 'eth', 'trx', 'sol', 'algo', 'usdt']

  const handleOverrideChange = useCallback((c: CurrencyKey, f: 'reward' | 'blockTime', v: string) => {
    setOverrides(prev => ({ ...prev, [c]: { ...prev[c], [f]: v === '' ? undefined : parseFloat(v) } }))
  }, [])

  return (
    <div className="space-y-6">

      {/* ── First container (Consists ONLY of: League, Your Mining Power, and Network Power) ── */}
      <Card>
        {/* Fetch league + power from a public RollerCoin profile */}
        <div className="p-2 pb-4 mb-2 border-b border-slate-700/50">
          <label className="text-sm font-semibold text-slate-300 mb-1.5 block">Fetch from RollerCoin</label>
          <UsernameFetch onLoaded={applyProfile} fallbackHint="You can still choose the league and type your power below." />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-2">
          {/* 1. League */}
          <div className="relative">
            <label className="text-sm font-semibold text-slate-300 mb-1.5 block">League</label>
            <button
              type="button"
              id="leagueSelectorBtn"
              onClick={() => setLeagueDropdownOpen(!leagueDropdownOpen)}
              className="w-full bg-[#0f0b17] border border-slate-700 hover:border-slate-650 rounded-xl text-sm text-white px-3.5 py-1.5 flex items-center justify-between transition-colors focus:outline-none focus:border-purple-500"
            >
              <div className="flex items-center gap-2.5">
                {LEAGUE_IMAGES[selectedLeague as League] ? (
                  <img
                    src={LEAGUE_IMAGES[selectedLeague as League]}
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
                <div className="absolute left-0 right-0 mt-2 bg-[#171024] border border-slate-700/80 rounded-xl shadow-2xl z-30 max-h-80 overflow-y-auto divide-y divide-slate-800/40 custom-scrollbar">
                  {LEAGUES.map(l => {
                    const imgUrl = LEAGUE_IMAGES[l as League];
                    const isSelected = selectedLeague === l;
                    return (
                      <button
                        key={l}
                        type="button"
                        onClick={() => {
                          setSelectedLeague(l);
                          setLeagueDropdownOpen(false);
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
                        <span className="text-xs font-semibold tracking-wide">{l}</span>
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
            <label className="text-sm font-semibold text-slate-300 mb-1.5 block">Your Mining Power</label>
            <div className="flex gap-2">
              <input
                type="number" min="0" step="any" value={power}
                onChange={e => setPower(e.target.value)}
                placeholder="100"
                className="flex-1 min-w-0 bg-[#0f0b17] border border-slate-700 rounded-xl text-sm text-white px-4 py-2.5 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 placeholder:text-slate-500"
              />
              <select value={unit} onChange={e => setUnit(e.target.value as PowerUnit)}
                className="bg-[#0f0b17] border border-slate-700 rounded-xl text-sm text-white px-3 py-2.5 focus:outline-none focus:border-purple-500 w-[88px] shrink-0"
              >
                {POWER_UNITS.map(u => <option key={u} value={u} className="bg-[#1a1328]">{u}</option>)}
              </select>
            </div>
          </div>

          {/* 3. League network power */}
          <div>
            <label className="text-sm font-semibold text-slate-300 mb-1.5 block">League Network Power</label>
            {pasteApplied ? (
              <div className="flex items-center gap-2 h-[42px]">
                <div className="flex-1 flex items-center gap-2 px-3 py-2 bg-green-900/20 border border-green-700/30 rounded-xl overflow-hidden">
                  <CheckCircle className="h-4 w-4 text-green-400 shrink-0" />
                  <span className="text-xs text-green-400 font-medium truncate">{pasteCount} currencies · {pasteLeague}</span>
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
                    {live.loading && !live.data
                      ? <RefreshCw className="h-4 w-4 text-slate-400 animate-spin shrink-0" />
                      : <CheckCircle className="h-4 w-4 text-green-400 shrink-0" />}
                    <span className={`text-xs font-medium truncate ${live.data ? 'text-green-400' : 'text-slate-400'}`}>
                      {live.data ? `From RollerCoin · ${Object.keys(live.data.currencies).length} currencies` : 'Getting league stats…'}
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
                <button onClick={() => setShowHistory(true)} title="Paste history"
                  className="relative px-3 h-[42px] bg-transparent border border-slate-700 hover:border-blue-500/50 text-slate-400 hover:text-blue-400 rounded-xl transition-all flex items-center"
                >
                  <History className="h-4 w-4" />
                  {history.length > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 h-4 w-4 rounded-full bg-blue-500 text-white text-[9px] flex items-center justify-center font-bold">
                      {history.length > 9 ? '9+' : history.length}
                    </span>
                  )}
                </button>
              </div>
            )}
            <p className="text-xs text-slate-500 mt-1">
              {pasteApplied && pasteTime
                ? `Pasted stats from ${formatTs(pasteTime)}`
                : live.data
                  ? `RollerCoin's daily average for ${live.data.date} (UTC). Paste stats for a live snapshot.`
                  : live.error
                    ? `${live.error} You can paste the stats instead.`
                    : 'Click Paste Stats or History to configure network details'}
            </p>
          </div>
        </div>
      </Card>

      {/* ── Paste modal ── */}
      <AnimatePresence>
        {showPaste && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setShowPaste(false)} />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-lg bg-[#1a1328] border border-slate-700/50 rounded-2xl shadow-2xl"
            >
              <div className="p-5 border-b border-slate-700/50 flex items-center justify-between">
                <div>
                  <h3 className="font-display font-semibold text-white">Paste League Stats</h3>
                  <p className="text-xs text-slate-400 mt-0.5">Copy all text from RollerCoin\'s league page and paste below</p>
                </div>
                <button onClick={() => setShowPaste(false)} className="text-slate-400 hover:text-white"><X className="h-5 w-5" /></button>
              </div>
              <div className="p-5 space-y-4">
                <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-800/50 rounded-lg">
                  <span className="text-xs text-slate-400">Applying to:</span>
                  {LEAGUE_IMAGES[selectedLeague as League] ? (
                    <img
                      src={LEAGUE_IMAGES[selectedLeague as League]}
                      alt=""
                      className="h-6 w-6 object-contain shrink-0"
                      referrerPolicy="no-referrer"
                    />
                  ) : null}
                  <span className="text-xs font-semibold text-purple-400">{selectedLeague}</span>
                </div>
                <textarea
                  value={pasteText}
                  onChange={e => { setPasteText(e.target.value); setPasteErrors([]) }}
                  placeholder={'RST\n1%\nPower\n4.475 Zh/s\n...\nPer block\n81 RST\nBlock time\n00:00:00\n...'}
                  className="w-full bg-[#0f0b17] border border-slate-700 rounded-xl text-xs text-white px-4 py-3 focus:outline-none focus:border-purple-500 resize-none h-52 placeholder:text-slate-600 font-mono"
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
      </AnimatePresence>

      {/* ── History modal (Per league, no delete button) ── */}
      <AnimatePresence>
        {showHistory && (
          <HistoryPanel history={history} onApply={handleApplyHistoryEntry} onClose={() => setShowHistory(false)} />
        )}
      </AnimatePresence>

      {/* ── Settings icon modal ── */}
      <AnimatePresence>
        {showSettings && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setShowSettings(false)} />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-3xl bg-[#141721] border border-slate-700/50 rounded-2xl shadow-2xl max-h-[85vh] flex flex-col"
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

                {/* Sort Toggle in Settings */}
                <div className="space-y-2 pt-4 border-t border-slate-800">
                  <label className="text-sm font-semibold text-white block">Currency Sorting</label>
                  <p className="text-xs text-slate-400 font-sans">Toggle how the calculator results table is ordered.</p>
                  <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-300 hover:text-white select-none bg-slate-900/40 p-4 rounded-xl border border-slate-800 max-w-sm">
                    <input
                      type="checkbox"
                      checked={sortByUsd}
                      onChange={handleToggleSortByUsd}
                      className="rounded border-slate-700 bg-[#0f0b17] text-purple-400 focus:ring-0 h-4 w-4"
                    />
                    <span>Arrange currencies by highest USD earnings first</span>
                  </label>
                </div>

                {/* 2. Choose what to put in the table */}
                <div className="space-y-4 pt-4 border-t border-slate-800">
                  <label className="text-sm font-semibold text-white block">Select Columns to Display</label>
                  <p className="text-xs text-slate-400">Network Power is always displayed. Select additional metrics to show.</p>
                  <div className="flex flex-wrap gap-x-6 gap-y-2.5 bg-slate-900/40 p-4 rounded-xl border border-slate-800">
                    {[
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
                          className="rounded border-slate-700 bg-[#0f0b17] text-purple-400 focus:ring-0 h-4 w-4"
                        />
                        {col.label}
                      </label>
                    ))}
                  </div>

                  {visibleCols.includes('perCustom') && (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3 bg-slate-900/20 p-4 rounded-xl border border-slate-800/80">
                      <div className="text-xs font-medium text-slate-300">Set Custom Target Rate:</div>
                      <div className="flex items-center gap-2 flex-1 max-w-sm">
                        <input
                          type="number"
                          min="1"
                          step="any"
                          value={customPeriodValue}
                          onChange={e => {
                            const val = parseFloat(e.target.value) || 1
                            setCustomPeriodValue(val)
                            localStorage.setItem('roller_toolkit_custom_period_val', String(val))
                          }}
                          className="w-20 bg-[#0f0b17] border border-slate-700 rounded-lg text-xs text-white px-2.5 py-1.5 focus:outline-none focus:border-purple-500"
                        />
                        <select
                          value={customPeriodUnit}
                          onChange={e => {
                            const unitVal = e.target.value as any
                            setCustomPeriodUnit(unitVal)
                            localStorage.setItem('roller_toolkit_custom_period_unit', unitVal)
                          }}
                          className="bg-[#0f0b17] border border-slate-700 rounded-lg text-xs text-white px-2.5 py-1.5 focus:outline-none focus:border-purple-500"
                        >
                          <option value="hours" className="bg-[#1a1328]">Hour(s)</option>
                          <option value="days" className="bg-[#1a1328]">Day(s)</option>
                          <option value="weeks" className="bg-[#1a1328]">Week(s)</option>
                          <option value="months" className="bg-[#1a1328]">Month(s)</option>
                        </select>
                      </div>
                    </div>
                  )}
                </div>

                {/* 3. Choose which currencies to show in table */}
                <div className="space-y-3 pt-4 border-t border-slate-800">
                  <label className="text-sm font-semibold text-white block">Filter Table Currencies</label>
                  <p className="text-xs text-slate-400">Select which cryptocurrencies are rendered in results list (Only showing mineable currencies in {selectedLeague}).</p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3 bg-slate-900/40 p-4 rounded-xl border border-slate-800">
                    {CURRENCY_ORDER.filter(cur => rewardRow && rewardRow[cur] != null && timeRow && timeRow[cur] != null).map(cur => {
                      const cfg = CURRENCY_CONFIG[cur]
                      const isChecked = visibleCurrencies.includes(cur)
                      return (
                        <label key={cur} className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-300 hover:text-white select-none">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleCurrency(cur)}
                            className="rounded border-slate-700 bg-[#0f0b17] text-purple-400 focus:ring-0 h-4 w-4"
                          />
                          <img src={RC.currencyIcon(cur)} alt="" className="h-4 w-4 shrink-0" onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />
                          <span>{cfg.symbol}</span>
                        </label>
                      )
                    })}
                  </div>
                </div>

                {/* 4. Manual Overrides (Side-only adjustments) */}
                {rewardRow && timeRow && (
                  <div className="space-y-3 pt-4 border-t border-slate-800">
                    <div className="flex items-center justify-between">
                      <label className="text-sm font-semibold text-white block">Manual Overrides (Your Side Only)</label>
                      {Object.keys(overrides).length > 0 && (
                        <button
                          onClick={() => setOverrides({})}
                          className="text-xs text-red-400 hover:text-red-300 transition-colors"
                        >
                          Clear all overrides
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-slate-400">Adjust timings and rewards dynamically. These parameters are not saved to Supabase.</p>
                    <div className="max-h-[30vh] overflow-y-auto border border-slate-800 rounded-xl divide-y divide-slate-800 bg-slate-900/30">
                      {CURRENCY_ORDER.filter(c => rewardRow[c] != null).map(currency => {
                        const cfg = CURRENCY_CONFIG[currency]
                        const customReward = overrides[currency]?.reward
                        const customBlockTime = overrides[currency]?.blockTime
                        return (
                          <div key={currency} className="p-3 flex items-center justify-between gap-4 flex-wrap">
                            <div className="flex items-center gap-2.5">
                              <img src={RC.currencyIcon(currency)} alt="" className="h-5 w-5" onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />
                              <span className="text-xs font-bold text-white">{cfg.symbol}</span>
                            </div>
                            <div className="flex items-center gap-2 mt-1 sm:mt-0">
                              <div>
                                <span className="text-[10px] text-slate-500 uppercase block mb-0.5">Reward</span>
                                <input
                                  type="number"
                                  step="any"
                                  placeholder={String(rewardRow[currency] ?? '')}
                                  value={customReward ?? ''}
                                  onChange={e => handleOverrideChange(currency, 'reward', e.target.value)}
                                  className="w-24 bg-[#0a0710] border border-slate-700 rounded-lg text-xs text-white px-2 py-1 focus:outline-none focus:border-purple-500"
                                />
                              </div>
                              <div>
                                <span className="text-[10px] text-slate-500 uppercase block mb-0.5">Block Time</span>
                                <input
                                  type="number"
                                  placeholder={String(timeRow[currency] ?? '')}
                                  value={customBlockTime ?? ''}
                                  onChange={e => handleOverrideChange(currency, 'blockTime', e.target.value)}
                                  className="w-24 bg-[#0a0710] border border-slate-700 rounded-lg text-xs text-white px-2 py-1 focus:outline-none focus:border-purple-500"
                                />
                              </div>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}

              </div>

              <div className="p-4 border-t border-slate-700/50 bg-slate-950/20 flex justify-end shrink-0">
                <Button variant="primary" onClick={() => setShowSettings(false)}>Apply Configurations</Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ── Stale warning ── */}
      {priceData?.isStale && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-amber-900/20 border border-amber-700/30 text-amber-400 text-sm">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{priceData.source === 'fallback' ? 'Live API services are currently unreachable. Cached or zeroed prices in use.' : 'Using cached conversion prices. Force reload using Settings or Refresh.'}</span>
        </div>
      )}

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
          <div className="p-4 border-b border-slate-700/50 flex items-center justify-between flex-wrap gap-4">
            <div className="flex items-center gap-3">
              {LEAGUE_IMAGES[selectedLeague as League] ? (
                <img
                  src={LEAGUE_IMAGES[selectedLeague as League]}
                  alt=""
                  className="h-10 w-10 object-contain filter drop-shadow-[0_2px_5px_rgba(0,0,0,0.5)] shrink-0"
                  referrerPolicy="no-referrer"
                />
              ) : null}
              <div>
                <h3 className="font-display font-semibold text-white">Results — {selectedLeague}</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {power} {unit} mining power
                  {pasteApplied && <span className="text-green-400 ml-1">· Pasted network data applied ✓</span>}
                  {!pasteApplied && live.data && <span className="text-green-400 ml-1">· RollerCoin league stats ✓</span>}
                  {overrideCount > 0 && <span className="text-purple-400 ml-1">· {overrideCount} custom override{overrideCount > 1 ? 's' : ''}</span>}
                  {!pasteApplied && !live.data && <span className="ml-1 text-slate-400">· Paste stats to calculate precise values</span>}
                </p>
              </div>
            </div>

            {/* Header Toolbar containing: Binance/API indicator, Sort by USD toggle, Refresh button, settings icon button */}
            <div className="flex items-center gap-2.5 flex-wrap">
              {priceData && (
                <div className="flex items-center gap-2 bg-[#0f0b17] px-2.5 py-1.5 rounded-xl border border-slate-800">
                  <SourceBadge source={priceData.source} isStale={priceData.isStale} />
                  <Button variant="ghost" size="sm" onClick={() => fetchPrices(true)} loading={pricesLoading} icon={<RefreshCw className="h-3.5 w-3.5" />}>
                    Refresh
                  </Button>
                </div>
              )}

              {/* Sort by USD toggle */}
              <button
                onClick={handleToggleSortByUsd}
                className={`flex items-center gap-2 px-3 py-2 text-xs font-semibold border rounded-xl transition-all shadow-md ${sortByUsd
                  ? 'bg-purple-500/15 border-purple-500/40 text-purple-400 font-bold'
                  : 'bg-slate-800/40 border-slate-700 text-slate-300 hover:text-white'
                  }`}
                title="Arrange currencies by highest USD earnings first"
              >
                <DollarSign className="h-3.5 w-3.5" />
                <span>Sort by USD</span>
              </button>

              {/* Settings icon button */}
              <button
                onClick={() => setShowSettings(true)}
                className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white transition-all shadow-md relative"
                title="Calculator Settings & Overrides"
              >
                <Settings className="h-4.5 w-4.5" />
                {overrideCount > 0 && (
                  <span className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-purple-500 text-white text-[9px] flex items-center justify-center font-bold font-mono">
                    {overrideCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-slate-700/50">
                  <th className="text-left py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wide">Currency</th>

                  <th className="text-right py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wide hidden sm:table-cell">Network Power</th>

                  {visibleCols.includes('perBlock') && (
                    <th className="text-right py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wide">Per Block</th>
                  )}
                  {visibleCols.includes('perDay') && (
                    <th className="text-right py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wide">Daily</th>
                  )}
                  {visibleCols.includes('perWeek') && (
                    <th className="text-right py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wide hidden sm:table-cell">Weekly</th>
                  )}
                  {visibleCols.includes('perMonth') && (
                    <th className="text-right py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wide hidden md:table-cell">Monthly</th>
                  )}
                  {visibleCols.includes('perYear') && (
                    <th className="text-right py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wide hidden lg:table-cell">Yearly</th>
                  )}
                  {visibleCols.includes('perCustom') && (
                    <th className="text-right py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wide">
                      Per {customPeriodValue} {customPeriodValue === 1 ? customPeriodUnit.slice(0, -1) : customPeriodUnit}
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {earnings.map(row => {
                  const cfg = CURRENCY_CONFIG[row.currency]
                  const { value: npVal, unit: npUnit } = ghToDisplay(row.netPowerGh)
                  const prices = priceData?.prices as unknown as Record<string, number> ?? {}
                  const usdPerDay = cfg.inGame ? null : (prices[row.currency] ?? 0) * row.perDay

                  return (
                    <tr key={row.currency}
                      className={`border-b border-slate-700/30 hover:bg-slate-800/30 transition-colors ${row.hasOverride ? 'bg-purple-900/5' : row.fromPaste ? 'bg-green-900/5' : ''}`}
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <img src={RC.currencyIcon(row.currency)} alt="" className="h-5 w-5" onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />
                          <div>
                            <p className="text-sm font-medium text-white">{cfg.symbol}</p>
                            <p className="text-xs text-slate-500">{cfg.label}</p>
                          </div>
                          {row.hasOverride && <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-400 border border-purple-500/30">Override</span>}
                          {cfg.inGame && <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-400 border border-purple-500/30 hidden sm:inline">In-Game</span>}
                        </div>
                      </td>

                      <td className="py-3 px-4 text-right hidden sm:table-cell">
                        <span className="text-xs font-mono text-slate-400">{npVal.toFixed(3)} {npUnit}</span>
                      </td>

                      {visibleCols.includes('perBlock') && (
                        <td className="py-3 px-4 text-right">
                          <span className="text-sm text-slate-300 font-mono">{formatCrypto(row.perBlock, row.currency)}</span>
                        </td>
                      )}

                      {visibleCols.includes('perDay') && (
                        <td className="py-3 px-4 text-right">
                          <p className="text-sm text-slate-300 font-mono">{formatCrypto(row.perDay, row.currency)}</p>
                          {usdPerDay != null && <p className="text-xs text-green-400 font-medium">{formatUSD(usdPerDay)}</p>}
                        </td>
                      )}

                      {visibleCols.includes('perWeek') && (
                        <td className="py-3 px-4 text-right hidden sm:table-cell">
                          <p className="text-sm text-slate-300 font-mono">{formatCrypto(row.perWeek, row.currency)}</p>
                          {usdPerDay != null && <p className="text-xs text-green-400 font-medium">{formatUSD(usdPerDay * 7)}</p>}
                        </td>
                      )}

                      {visibleCols.includes('perMonth') && (
                        <td className="py-3 px-4 text-right hidden md:table-cell">
                          <p className="text-sm text-slate-300 font-mono">{formatCrypto(row.perMonth, row.currency)}</p>
                          {usdPerDay != null && <p className="text-xs text-green-400 font-medium">{formatUSD(usdPerDay * 30)}</p>}
                        </td>
                      )}

                      {visibleCols.includes('perYear') && (
                        <td className="py-3 px-4 text-right hidden lg:table-cell">
                          <p className="text-sm text-slate-300 font-mono">{formatCrypto(row.perYear, row.currency)}</p>
                          {usdPerDay != null && <p className="text-xs text-green-400 font-medium">{formatUSD(usdPerDay * 365)}</p>}
                        </td>
                      )}

                      {visibleCols.includes('perCustom') && (
                        <td className="py-3 px-4 text-right">
                          <p className="text-sm text-slate-300 font-mono">{formatCrypto(row.perCustom, row.currency)}</p>
                          {usdPerDay != null && (
                            <p className="text-xs text-green-400 font-medium">
                              {formatUSD(usdPerDay * getCustomMultiplier(customPeriodValue, customPeriodUnit))}
                            </p>
                          )}
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

        </Card>
      )}

      {/* ── Prices + Withdrawals (collapsible lists) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">

        {/* Live prices */}
        <CollapsibleSection
          title="Conversion Currency Rates"
          icon={<TrendingUp className="h-4 w-4 text-green-400" />}
          defaultOpen={false}
        >
          <table className="w-full">
            <thead>
              <tr className="border-b border-slate-700/50">
                <th className="text-left py-2.5 px-4 text-xs font-medium text-slate-400 uppercase tracking-wide">Currency</th>
                <th className="text-right py-2.5 px-4 text-xs font-medium text-slate-400 uppercase tracking-wide">Price (USD)</th>
              </tr>
            </thead>
            <tbody>
              {marketCurrencies.map(c => {
                const cfg = CURRENCY_CONFIG[c]
                const price = priceData ? (priceData.prices as any)[c] as number | undefined : undefined
                return (
                  <tr key={c} className="border-b border-slate-700/30 hover:bg-slate-800/30 transition-colors last:border-0">
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-2.5">
                        <img src={RC.currencyIcon(c)} alt="" className="h-5 w-5" onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />
                        <div>
                          <p className="text-sm font-medium text-white">{cfg.symbol}</p>
                          <p className="text-xs text-slate-500">{cfg.label}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {pricesLoading
                        ? <span className="text-xs text-slate-500">Loading...</span>
                        : <span className="text-sm font-mono text-slate-300">{price != null ? formatUSD(price) : '—'}</span>
                      }
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </CollapsibleSection>

        {/* Minimum withdrawals */}
        <CollapsibleSection
          title="Minimum Withdrawals"
          icon={<DollarSign className="h-4 w-4 text-blue-400" />}
          defaultOpen={false}
        >
          <table className="w-full">
            <thead>
              <tr className="border-b border-slate-700/50">
                <th className="text-left py-2.5 px-4 text-xs font-medium text-slate-400 uppercase tracking-wide">Currency</th>
                <th className="text-right py-2.5 px-4 text-xs font-medium text-slate-400 uppercase tracking-wide">Min Amount</th>
                <th className="text-right py-2.5 px-4 text-xs font-medium text-slate-400 uppercase tracking-wide">USD Value</th>
              </tr>
            </thead>
            <tbody>
              {marketCurrencies.map(c => {
                const cfg = CURRENCY_CONFIG[c]
                const minAmt = MIN_WITHDRAWALS[c]
                const price = priceData ? (priceData.prices as any)[c] as number | undefined : undefined
                const usdVal = minAmt != null && price != null ? minAmt * price : null
                return (
                  <tr key={c} className="border-b border-slate-700/30 hover:bg-slate-800/30 transition-colors last:border-0">
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-2.5">
                        <img src={RC.currencyIcon(c)} alt="" className="h-5 w-5" onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />
                        <span className="text-sm font-medium text-white">{cfg.symbol}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {minAmt != null
                        ? <span className="text-sm font-mono font-medium text-white">{minAmt} {cfg.symbol}</span>
                        : <span className="text-sm text-slate-500 italic">N/A</span>
                      }
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {usdVal != null
                        ? <span className="text-sm font-mono text-slate-400">{formatUSD(usdVal)}</span>
                        : <span className="text-sm text-slate-500 italic">N/A</span>
                      }
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </CollapsibleSection>
      </div>

    </div>
  )
}

import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  Database,
  LogOut,
  Layers,
  Grid,
  Settings,
  History,
  RefreshCw,
  Plus,
  Trash2,
  Edit3,
  Save,
  X,
  AlertTriangle,
  CheckCircle,
  Zap,
  Link,
  Search,
  Image as ImageIcon,
  ChevronLeft,
  ChevronRight
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import { pushTableToSheets } from '../../lib/sheets'
import { adminMutate } from '../../lib/adminApi'
import { Card } from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { Spinner } from '../../components/ui/Spinner'
import { Modal } from '../../components/ui/Modal'
import { useMiners } from '../../hooks/useMiners'
import { useRacks } from '../../hooks/useRacks'
import { useSets } from '../../hooks/useSets'
import { useBlockSettings } from '../../hooks/useBlockSettings'
import { LEAGUE_IMAGES, League } from '../../constants'
import { RC } from '../../lib/utils'
import { RcCollectionImport } from './RcCollectionImport'
import type { CurrencyKey, ChangeHistory, SheetsConfig } from '../../types'

type Tab = 'overview' | 'miners' | 'racks' | 'sets' | 'blocks' | 'history' | 'deleted' | 'rc-import'

const CURRENCY_ORDER: CurrencyKey[] = [
  'rlt', 'rst', 'btc', 'ltc', 'bnb', 'pol', 'xrp', 'doge', 'eth', 'trx', 'sol', 'algo', 'hmt', 'usdt'
]

const formatTableName = (name: string) => {
  if (name === 'block_rewards') return 'Block Rewards'
  if (name === 'block_times') return 'Block Times'
  return name.charAt(0).toUpperCase() + name.slice(1)
}

// ── Overview tab ──────────────────────────────
function OverviewTab({
  minerCount, rackCount, setCount,
}: { minerCount: number; rackCount: number; setCount: number }) {
  const stats = [
    { label: 'Miners', value: minerCount, icon: Zap, color: 'text-purple-400' },
    { label: 'Racks', value: rackCount, icon: Grid, color: 'text-blue-400' },
    { label: 'Sets', value: setCount, icon: Layers, color: 'text-purple-400' },
  ]

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {stats.map(s => (
          <Card key={s.label} padding="md">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-slate-800 flex items-center justify-center">
                <s.icon className={`h-5 w-5 ${s.color}`} />
              </div>
              <div>
                <p className="font-display font-bold text-2xl text-white">{s.value}</p>
                <p className="text-xs text-slate-400">{s.label} in database</p>
              </div>
            </div>
          </Card>
        ))}
      </div>

      <div className="pt-6 border-t border-slate-800/60 space-y-4">
        <h3 className="text-lg font-display font-semibold text-white flex items-center gap-2">
          <Link className="h-5 w-5 text-purple-400" />
          Google Sheets Synchronization
        </h3>
        <SheetsSyncTab />
      </div>
    </div>
  )
}

const getNumericStep = (value: string | number | null): string => {
  if (value == null || value === '') return 'any'
  const valStr = String(value)
  const dotIndex = valStr.indexOf('.')
  if (dotIndex === -1) return '1'
  const decimals = valStr.length - dotIndex - 1
  if (decimals <= 0) return '1'
  return (1 / Math.pow(10, decimals)).toFixed(decimals)
}

// ── Block settings tab ────────────────────────
function BlockSettingsTab() {
  const { rewards, times, loading, refetch } = useBlockSettings()
  const { user } = useAuth()
  const [savingAll, setSavingAll] = useState(false)
  const [edits, setEdits] = useState<Record<string, Record<string, string>>>({})
  const [tab, setTab] = useState<'rewards' | 'times'>('rewards')

  const rows = tab === 'rewards' ? rewards : times
  const source = tab === 'rewards' ? 'block_rewards' : 'block_times'

  const handleEdit = (league: string, currency: string, value: string) => {
    setEdits(prev => ({
      ...prev,
      [league]: { ...prev[league], [currency]: value },
    }))
  }

  const handleSaveAll = async () => {
    const leaguesToSave = Object.keys(edits)
    if (leaguesToSave.length === 0) return

    setSavingAll(true)
    try {
      const promises = leaguesToSave.map(async (league) => {
        const row = rows.find(r => r.league === league)
        if (!row) return

        const changes = edits[league] ?? {}
        const updates: Record<string, number | null> = {}

        for (const [currency, val] of Object.entries(changes)) {
          updates[currency] = val === '' ? null : parseFloat(val)
        }

        await adminMutate('update', source, { ...updates, updated_at: new Date().toISOString() }, { league })

        await adminMutate('insert', 'change_history', {
          table_name: source,
          action: 'update',
          record_id: league,
          record_name: league,
          changes: updates,
          changed_by: user?.email,
        })
      })

      await Promise.all(promises)
      setEdits({})
      refetch()
      const tableName = source === 'block_rewards' ? 'block_rewards' : 'block_times'
      pushTableToSheets(tableName as any).catch(err => console.error(`[SHEETS] Background push failed for ${tableName}:`, err))
    } catch (err: any) {
      console.error("Error saving all block changes:", err)
      alert(`Error saving all block changes: ${err.message || err}`)
    } finally {
      setSavingAll(false)
    }
  }

  if (loading) return <Spinner size="lg" label="Loading block settings..." className="py-12" />

  const availableCurrencies = CURRENCY_ORDER.filter(c =>
    rows.some(r => r[c] != null)
  )

  const modifiedCount = Object.keys(edits).length

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-4 bg-slate-900/10 p-1.5 rounded-2xl border border-slate-800/40">
        <div className="flex gap-1.5">
          {(['rewards', 'times'] as const).map(t => (
            <button
              key={t}
              onClick={() => {
                setTab(t)
                setEdits({}) // Clear edits on tab switch
              }}
              className={`px-4 py-2 rounded-xl text-sm font-semibold border transition-all ${tab === t
                ? 'bg-purple-500/15 border-purple-500/30 text-purple-400 font-bold'
                : 'bg-transparent border-transparent text-slate-400 hover:text-white hover:bg-slate-800/10'
                }`}
            >
              {t === 'rewards' ? 'Block Rewards' : 'Block Times'}
            </button>
          ))}
        </div>

        {modifiedCount > 0 && (
          <div className="flex items-center gap-3 pr-2 animate-fade-in">
            <span className="text-xs text-purple-400 font-medium tracking-wide">
              {modifiedCount} league{modifiedCount > 1 ? 's' : ''} modified
            </span>
            <Button
              onClick={() => setEdits({})}
              variant="outline"
              size="sm"
              className="border-slate-700 hover:border-slate-600 text-slate-300 hover:text-white"
            >
              Cancel
            </Button>
            <Button
              onClick={handleSaveAll}
              loading={savingAll}
              icon={<Save className="h-3.5 w-3.5" />}
              className="bg-purple-500 text-white hover:bg-purple-600 shadow-lg shadow-purple-500/15 font-semibold text-xs py-1.5 px-3.5 rounded-xl transition-all"
            >
              Save
            </Button>
          </div>
        )}
      </div>

      <Card padding="none">
        <div className="overflow-x-auto rounded-2xl">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-700/50 bg-[#130d1f]/40 select-none">
                <th className="py-3 px-4 text-slate-400 font-bold uppercase tracking-wider sticky left-0 bg-[#130d1f] border-r border-slate-700/50 z-10 w-24 text-center">
                  League
                </th>
                {availableCurrencies.map(c => {
                  const iconUrl = RC.currencyIcon(c)
                  return (
                    <th key={c} className="py-3 px-3 text-slate-400 font-bold uppercase tracking-wider text-center" style={{ minWidth: '130px' }}>
                      <div className="flex flex-col items-center justify-center gap-1">
                        <img
                          src={iconUrl}
                          alt={c}
                          title={c.toUpperCase()}
                          className="h-6 w-6 object-contain filter drop-shadow-[0_1px_3px_rgba(0,0,0,0.5)] transition-transform hover:scale-110 cursor-help"
                          referrerPolicy="no-referrer"
                          onError={e => {
                            const img = e.target as HTMLImageElement;
                            img.style.display = 'none';
                          }}
                        />
                      </div>
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map(row => {
                const hasEdits = Object.keys(edits[row.league] ?? {}).length > 0
                const leagueKey = row.league as League;
                const imgUrl = LEAGUE_IMAGES[leagueKey];
                return (
                  <tr key={row.league} className={`border-b border-slate-700/20 transition-colors hover:bg-slate-800/15 ${hasEdits ? 'bg-purple-500/5 hover:bg-purple-500/8' : ''}`}>
                    <td className="py-3 px-4 sticky left-0 bg-[#1a1328] border-r border-slate-700/50 text-center">
                      <div className="flex items-center justify-center">
                        {imgUrl ? (
                          <img
                            src={imgUrl}
                            alt={row.league}
                            title={row.league}
                            className="h-8 w-8 object-contain shrink-0 filter drop-shadow-[0_1.5px_4px_rgba(0,0,0,0.5)] hover:scale-115 transition-transform"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className="h-8 w-8 rounded bg-slate-800 flex items-center justify-center text-[10px] text-slate-500 font-mono" title={row.league}>?</div>
                        )}
                      </div>
                    </td>
                    {availableCurrencies.map(c => {
                      const base = row[c] as number | null
                      const edit = edits[row.league]?.[c]
                      return (
                        <td key={c} className="py-3 px-3 text-center">
                          {base != null ? (
                            <div className="flex justify-center">
                              <input
                                type="number"
                                step={getNumericStep(edit ?? base)}
                                value={edit ?? String(base)}
                                onChange={e => handleEdit(row.league, c, e.target.value)}
                                className="w-28 bg-[#0a0710] border border-slate-700/80 rounded-lg text-xs font-mono text-white px-2 py-1.5 text-center focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500/20 transition-colors"
                              />
                            </div>
                          ) : (
                            <span className="text-slate-600 font-mono text-xs">—</span>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}

// ── Sheets sync tab ───────────────────────────
function SheetsSyncTab() {
  const [configs, setConfigs] = useState<SheetsConfig[]>([])
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState<string | null>(null)
  const [pushing, setPushing] = useState<string | null>(null)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')

  useEffect(() => {
    supabase.from('sheets_config').select('*').then(({ data }) => {
      if (data) {
        const sorted = (data as SheetsConfig[]).sort((a, b) => {
          const nameA = formatTableName(a.table_name).toLowerCase()
          const nameB = formatTableName(b.table_name).toLowerCase()
          return nameA.localeCompare(nameB)
        })
        setConfigs(sorted)
      }
      setLoading(false)
    })
  }, [])

  const handleSaveSheetId = async (config: SheetsConfig) => {
    try {
      await adminMutate(
        'update',
        'sheets_config',
        { sheet_id: editValue, updated_at: new Date().toISOString() },
        { id: config.id }
      )
      setConfigs(prev => prev.map(c => c.id === config.id ? { ...c, sheet_id: editValue } : c))
      setEditingId(null)
    } catch (err: any) {
      alert(`Error saving sheet ID: ${err.message}`)
    }
  }

  const handleSync = async (tableName: string) => {
    setSyncing(tableName)
    setMessage(null)
    try {
      const sessionRes = await supabase.auth.getSession()
      const token = sessionRes.data.session?.access_token
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (token) headers['Authorization'] = `Bearer ${token}`

      const res = await fetch('/api/sheets/sync', {
        method: 'POST',
        headers,
        body: JSON.stringify({ table: tableName }),
      })
      const text = await res.text()
      let data: any = {}
      try {
        data = JSON.parse(text)
      } catch {
        throw new Error(`Server returned status ${res.status}: ${text.substring(0, 150) || 'Empty body'}`)
      }
      if (!res.ok) throw new Error(data.error ?? 'Sync failed')
      setMessage({ type: 'success', text: `${tableName} synced successfully — ${data.count ?? ''} records updated` })
      setConfigs(prev => prev.map(c =>
        c.table_name === tableName
          ? { ...c, last_synced_at: new Date().toISOString() }
          : c
      ))
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message })
    } finally {
      setSyncing(null)
    }
  }

  const handlePush = async (tableName: string) => {
    setPushing(tableName)
    setMessage(null)
    try {
      const sessionRes = await supabase.auth.getSession()
      const token = sessionRes.data.session?.access_token
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (token) headers['Authorization'] = `Bearer ${token}`

      const res = await fetch('/api/sheets/push', {
        method: 'POST',
        headers,
        body: JSON.stringify({ table: tableName }),
      })
      const text = await res.text()
      let data: any = {}
      try {
        data = JSON.parse(text)
      } catch {
        throw new Error(`Server returned status ${res.status}: ${text.substring(0, 150) || 'Empty body'}`)
      }
      if (!res.ok) throw new Error(data.error ?? 'Push failed')
      setMessage({ type: 'success', text: `${tableName} pushed to Google Sheets successfully` })
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message })
    } finally {
      setPushing(null)
    }
  }

  if (loading) return <Spinner size="lg" label="Loading sheets config..." className="py-12" />

  return (
    <div className="space-y-4">
      {message && (
        <motion.div
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          className={`flex items-center gap-2 px-4 py-3 rounded-xl border text-sm ${message.type === 'success'
            ? 'bg-green-900/20 border-green-700/30 text-green-400'
            : 'bg-red-900/20 border-red-700/30 text-red-400'
            }`}
        >
          {message.type === 'success'
            ? <CheckCircle className="h-4 w-4 shrink-0" />
            : <AlertTriangle className="h-4 w-4 shrink-0" />
          }
          {message.text}
        </motion.div>
      )}

      <div className="space-y-3">
        {configs.map(config => (
          <Card key={config.id} padding="md">
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-2">
                  <h4 className="font-display font-semibold text-white">
                    {formatTableName(config.table_name)}
                  </h4>
                  {config.last_synced_at && (
                    <Badge variant="success" size="sm">
                      Synced {new Date(config.last_synced_at).toLocaleDateString()}
                    </Badge>
                  )}
                </div>

                {/* Sheet ID input */}
                {editingId === config.id ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={editValue}
                      onChange={e => setEditValue(e.target.value)}
                      placeholder="Google Sheet ID"
                      className="flex-1 bg-[#0f0b17] border border-slate-700 rounded-xl text-sm text-white px-3 py-1.5 focus:outline-none focus:border-purple-500"
                    />
                    <Button size="sm" onClick={() => handleSaveSheetId(config)} icon={<Save className="h-3 w-3" />}>Save</Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}><X className="h-3 w-3" /></Button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-400 font-mono truncate max-w-xs">
                      {config.sheet_id || 'No sheet ID set'}
                    </span>
                    <button
                      onClick={() => { setEditingId(config.id); setEditValue(config.sheet_id) }}
                      className="text-slate-500 hover:text-purple-400 transition-colors"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="flex gap-2 shrink-0">
                <Button
                  size="sm"
                  variant="secondary"
                  loading={syncing === config.table_name}
                  disabled={!config.sheet_id || pushing === config.table_name}
                  onClick={() => handleSync(config.table_name)}
                  icon={<RefreshCw className="h-3.5 w-3.5" />}
                >
                  Pull from Sheet
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  loading={pushing === config.table_name}
                  disabled={!config.sheet_id || syncing === config.table_name}
                  onClick={() => handlePush(config.table_name)}
                  icon={<Link className="h-3.5 w-3.5" />}
                >
                  Push to Sheet
                </Button>
              </div>
            </div>
          </Card>
        ))}
      </div>

    </div>
  )
}

// ── Change history tab ────────────────────────
function HistoryTab() {
  const [history, setHistory] = useState<ChangeHistory[]>([])
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(0)
  const PAGE_SIZE = 20

  const load = async (p: number) => {
    setLoading(true)
    const { data } = await supabase
      .from('change_history')
      .select('*')
      .order('created_at', { ascending: false })
      .range(p * PAGE_SIZE, (p + 1) * PAGE_SIZE - 1)
    if (data) setHistory(data as ChangeHistory[])
    setLoading(false)
  }

  useEffect(() => { load(page) }, [page])

  const ACTION_COLORS: Record<string, string> = {
    insert: 'success',
    update: 'info',
    delete: 'danger',
    sync: 'warning',
    push: 'warning',
    bulk_import: 'orange',
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-display font-semibold text-white">Change History</h3>
        <Button size="sm" variant="ghost" onClick={() => load(page)} icon={<RefreshCw className="h-4 w-4" />}>
          Refresh
        </Button>
      </div>

      {loading ? (
        <Spinner size="lg" label="Loading history..." className="py-12" />
      ) : history.length === 0 ? (
        <Card>
          <p className="text-slate-400 text-sm text-center py-8">No history yet. Changes will appear here.</p>
        </Card>
      ) : (
        <Card padding="none">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-700/50">
                  <th className="text-left py-3 px-4 text-xs text-slate-400 font-medium uppercase">Time</th>
                  <th className="text-left py-3 px-4 text-xs text-slate-400 font-medium uppercase">Table</th>
                  <th className="text-left py-3 px-4 text-xs text-slate-400 font-medium uppercase">Action</th>
                  <th className="text-left py-3 px-4 text-xs text-slate-400 font-medium uppercase">Record</th>
                  <th className="text-left py-3 px-4 text-xs text-slate-400 font-medium uppercase">By</th>
                </tr>
              </thead>
              <tbody>
                {history.map(h => (
                  <tr key={h.id} className="border-b border-slate-700/30 hover:bg-slate-800/30">
                    <td className="py-2.5 px-4 text-xs text-slate-400 whitespace-nowrap">
                      {new Date(h.created_at).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-300">{formatTableName(h.table_name)}</td>
                    <td className="py-2.5 px-4">
                      <Badge variant={ACTION_COLORS[h.action] as any ?? 'default'} size="sm">
                        {h.action}
                      </Badge>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-300 max-w-[200px] truncate">
                      {h.record_name ?? h.record_id ?? '—'}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-400">{h.changed_by ?? 'admin'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="p-4 border-t border-slate-700/50 flex items-center justify-between">
            <Button
              size="sm"
              variant="ghost"
              disabled={page === 0}
              onClick={() => setPage(p => p - 1)}
            >
              Previous
            </Button>
            <span className="text-xs text-slate-400">Page {page + 1}</span>
            <Button
              size="sm"
              variant="ghost"
              disabled={history.length < PAGE_SIZE}
              onClick={() => setPage(p => p + 1)}
            >
              Next
            </Button>
          </div>
        </Card>
      )}
    </div>
  )
}

// Helper function to auto-generate Image ID from miner Name
const generateImageIdFromName = (name: string): string => {
  let id = name.toLowerCase();
  id = id.replace(/['.]/g, ''); // remove apostrophe and period
  id = id.replace(/\+/g, 'plus'); // + becomes plus
  id = id.replace(/[- ]/g, '_'); // hyphen and space become _
  id = id.replace(/[^a-z0-9_]/g, ''); // alphanumeric and underscores only
  return id;
};

// Helper function to parse market_id from direct code or full url
const parseMarketIdValue = (val: string): string => {
  if (!val) return '';
  const trimmed = val.trim();
  const match = trimmed.match(/\/miner\/([^/?#&\s]+)/i);
  if (match) {
    return match[1];
  }
  return trimmed;
};

// S4 placeholders by rarity
const S4_PLACEHOLDERS: Record<string, { power: string; bonus: string; market_id: string }> = {
  common: { power: '1160', bonus: '0.25', market_id: '59f05bdda8fa9b726b0742ca' },
  uncommon: { power: '3045', bonus: '0.26', market_id: '631f77828238ed283a23246b' },
  rare: { power: '8085', bonus: '0.28', market_id: '631f77838238ed283a232478' },
  epic: { power: '21315', bonus: '0.29', market_id: '631f77848238ed283a232485' },
  legendary: { power: '55965', bonus: '0.3', market_id: '631f77858238ed283a232492' },
  unreal: { power: '147000', bonus: '0.32', market_id: '631f77878238ed283a23249f' },
  legacy: { power: '3480', bonus: '0.37', market_id: '61bb6125698d2f88e80c7746' }
};

interface MinerEditModalProps {
  open: boolean
  onClose: () => void
  onSave: (form: any) => Promise<void>
  initialData: any
  saving: boolean
  sets: any[]
  s4Miner: any
}

function MinerEditModal({ open, onClose, onSave, initialData, saving, sets, s4Miner }: MinerEditModalProps) {
  const [minerForm, setMinerForm] = useState<any>(null)
  const [activeRarity, setActiveRarity] = useState<string>('common')

  const raritiesList = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'unreal', 'legacy'] as const

  useEffect(() => {
    if (open && initialData) {
      setMinerForm(JSON.parse(JSON.stringify(initialData)))
      setActiveRarity('common')
    } else if (!open) {
      setMinerForm(null)
    }
  }, [open, initialData])

  const getS4Placeholder = (rarity: string) => {
    if (s4Miner) {
      const rarityData = (s4Miner as any)[rarity];
      if (rarityData) {
        return {
          power: rarityData.power !== null && rarityData.power !== undefined ? String(rarityData.power) : (S4_PLACEHOLDERS[rarity]?.power || '1160'),
          bonus: rarityData.bonus !== null && rarityData.bonus !== undefined ? String(rarityData.bonus) : (S4_PLACEHOLDERS[rarity]?.bonus || '0'),
          market_id: rarityData.market_id || (S4_PLACEHOLDERS[rarity]?.market_id || '59f05bdda8fa9b726b0742ca')
        };
      }
    }
    return S4_PLACEHOLDERS[rarity] || { power: '1160', bonus: '0', market_id: '59f05bdda8fa9b726b0742ca' };
  };

  if (!open || !minerForm) return null

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={minerForm.isNew ? "Add Miner" : "Edit Miner"}
      size="lg"
    >
      <div className="space-y-5">
        {/* Split Basic details into beautiful grid */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">

          {/* Form Fields (3/4 width) */}
          <div className="lg:col-span-3 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Name field */}
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">
                  Name
                </label>
                <input
                  type="text"
                  className="w-full bg-[#0a0710] border border-slate-700 rounded-xl text-sm text-white px-4 py-2.5 focus:outline-none focus:border-purple-500 font-sans"
                  placeholder="RollerMiner S4"
                  value={minerForm.name}
                  onChange={e => {
                    const nameVal = e.target.value;
                    setMinerForm((prev: any) => {
                      if (!prev) return null;
                      const updated = { ...prev, name: nameVal };
                      if (prev.isNew) {
                        updated.id = generateImageIdFromName(nameVal);
                      }
                      return updated;
                    });
                  }}
                />
              </div>

              {/* Image ID */}
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">
                  Image ID
                </label>
                <input
                  type="text"
                  disabled={!minerForm.isNew}
                  className={`w-full bg-[#0a0710] border rounded-xl text-sm px-4 py-2.5 text-white focus:outline-none focus:border-purple-500 font-mono ${minerForm.isNew ? 'border-slate-700' : 'border-slate-800 opacity-60 text-slate-450 cursor-not-allowed'
                    }`}
                  placeholder="rollerminer_s4"
                  value={minerForm.id}
                  onChange={e => {
                    const typedId = e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '');
                    setMinerForm((prev: any) => prev ? { ...prev, id: typedId } : null);
                  }}
                />
              </div>
            </div>

            {/* Description Textarea */}
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">
                Description
              </label>
              <textarea
                rows={2}
                className="w-full bg-[#0a0710] border border-slate-700 rounded-xl text-sm text-white px-4 py-2.5 focus:outline-none focus:border-purple-500 font-sans resize-none"
                placeholder="Provide background context..."
                value={minerForm.description ?? ""}
                onChange={e => setMinerForm((prev: any) => prev ? { ...prev, description: e.target.value } : null)}
              />
            </div>

            {/* Tags (Optional) */}
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">
                Tags (Optional)
              </label>
              <input
                type="text"
                className="w-full bg-[#0a0710] border border-slate-700 rounded-xl text-sm text-white px-4 py-2.5 focus:outline-none focus:border-purple-500 font-sans"
                placeholder="e.g. event, exclusive, limited"
                value={minerForm.tags ? minerForm.tags.join(', ') : ''}
                onChange={e => {
                  const tags = e.target.value.split(',').map(trimmed => trimmed.trim());
                  setMinerForm((prev: any) => prev ? { ...prev, tags } : null);
                }}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {/* Cell */}
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">
                  Cell
                </label>
                <select
                  className="w-full bg-[#0a0710] border border-slate-700 rounded-xl text-sm text-white px-4 py-2.5 focus:outline-none focus:border-purple-500"
                  value={minerForm.cell}
                  onChange={e => setMinerForm((prev: any) => prev ? { ...prev, cell: Number(e.target.value) } : null)}
                >
                  <option value={1}>1</option>
                  <option value={2}>2</option>
                </select>
              </div>

              {/* Sellable */}
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">
                  Sellable
                </label>
                <select
                  className="w-full bg-[#0a0710] border border-slate-700 rounded-xl text-sm text-white px-4 py-2.5 focus:outline-none focus:border-purple-500"
                  value={minerForm.sellable ? "yes" : "no"}
                  onChange={e => setMinerForm((prev: any) => prev ? { ...prev, sellable: e.target.value === "yes" } : null)}
                >
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                </select>
              </div>

              {/* Set Association */}
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">
                  Set
                </label>
                <select
                  className="w-full bg-[#0a0710] border border-slate-700 rounded-xl text-sm text-white px-4 py-2.5 focus:outline-none focus:border-purple-500"
                  value={minerForm.set_id ?? ''}
                  onChange={e => setMinerForm((prev: any) => prev ? { ...prev, set_id: e.target.value || null } : null)}
                >
                  <option value="">None</option>
                  {sets.map(s => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Visual dark container preview (1/4 width) */}
          <div className="lg:col-span-1 flex flex-col justify-start items-center">
            <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">
              Preview
            </label>
            <div className="h-28 w-28 bg-[#140e21] border border-slate-700 rounded-2xl flex items-center justify-center p-2 relative overflow-hidden shadow-md">
              {minerForm.id ? (
                <img
                  key={minerForm.id}
                  src={`https://static.rollercoin.com/static/img/market/miners/${minerForm.id}.gif`}
                  alt=""
                  className="max-h-full max-w-full object-contain"
                  referrerPolicy="no-referrer"
                  onError={e => {
                    const img = e.target as HTMLImageElement;
                    img.className = 'hidden';
                  }}
                />
              ) : (
                <ImageIcon className="h-7 w-7 text-slate-500 animate-pulse" />
              )}
            </div>
          </div>
        </div>

        {/* Rarity configuration */}
        <div className="pt-2 border-t border-slate-800">
          <label className="block text-xs font-semibold text-slate-300 uppercase tracking-widest mb-2.5">
            Rarity
          </label>

          {/* Rarity Tabs */}
          <div className="flex flex-wrap gap-1 bg-[#0a0710] p-1 rounded-xl border border-slate-800 mb-4">
            {raritiesList.map(r => {
              const isSelected = activeRarity === r
              const hasValues = minerForm.rarities[r]?.power != null || minerForm.rarities[r]?.bonus != null
              const colors: Record<string, string> = {
                common: 'text-slate-400 border-slate-400',
                uncommon: 'text-green-400 border-green-500/20',
                rare: 'text-blue-400 border-blue-500/20',
                epic: 'text-purple-400 border-purple-500/20',
                legendary: 'text-amber-400 border-amber-500/20',
                unreal: 'text-red-400 border-red-500/20',
                legacy: 'text-rose-300 border-rose-400/20',
              }
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() => setActiveRarity(r)}
                  className={`flex-1 min-w-[75px] text-center px-1 py-1.5 rounded-lg text-xs font-medium capitalize transition-all border relative ${isSelected
                    ? 'bg-slate-800 text-white shadow-sm border-slate-600/50'
                    : `bg-transparent hover:bg-slate-800/15 ${colors[r] ?? 'text-slate-400'} border-transparent`
                    }`}
                >
                  {r}
                  {hasValues && (
                    <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-purple-500"></span>
                  )}
                </button>
              )
            })}
          </div>

          {/* Selected Rarity Fields */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 border border-slate-800 bg-[#0a0710]/40 rounded-xl p-4">
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                Power (Gh/s)
              </label>
              <input
                type="number"
                step="any"
                placeholder={getS4Placeholder(activeRarity).power}
                className="w-full bg-[#0a0710] border border-slate-800 rounded-xl text-sm text-white px-4 py-2.5 focus:outline-none focus:border-purple-500 font-mono"
                value={minerForm.rarities[activeRarity]?.power ?? ''}
                onChange={e => {
                  const val = e.target.value === '' ? null : parseFloat(e.target.value)
                  setMinerForm((prev: any) => ({
                    ...prev!,
                    rarities: {
                      ...prev!.rarities,
                      [activeRarity]: { ...prev!.rarities[activeRarity], power: val }
                    }
                  }))
                }}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                Bonus (%)
              </label>
              <input
                type="number"
                step="any"
                placeholder={getS4Placeholder(activeRarity).bonus}
                className="w-full bg-[#0a0710] border border-slate-800 rounded-xl text-sm text-white px-4 py-2.5 focus:outline-none focus:border-purple-500 font-mono"
                value={minerForm.rarities[activeRarity]?.bonus ?? ''}
                onChange={e => {
                  const val = e.target.value === '' ? null : parseFloat(e.target.value)
                  setMinerForm((prev: any) => ({
                    ...prev!,
                    rarities: {
                      ...prev!.rarities,
                      [activeRarity]: { ...prev!.rarities[activeRarity], bonus: val }
                    }
                  }))
                }}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1.5">
                Market ID/URL
              </label>
              <input
                type="text"
                placeholder={getS4Placeholder(activeRarity).market_id}
                className="w-full bg-[#0a0710] border border-slate-800 rounded-xl text-sm text-white px-4 py-2.5 focus:outline-none focus:border-[#a855f7] font-mono"
                value={minerForm.rarities[activeRarity]?.market_id ?? ''}
                onChange={e => {
                  const val = e.target.value === '' ? null : e.target.value
                  const parsedVal = parseMarketIdValue(val || '')
                  setMinerForm((prev: any) => ({
                    ...prev!,
                    rarities: {
                      ...prev!.rarities,
                      [activeRarity]: { ...prev!.rarities[activeRarity], market_id: parsedVal || null }
                    }
                  }))
                }}
              />
            </div>
          </div>
        </div>

        {/* Actions Footer */}
        <div className="flex justify-end gap-3 pt-4 border-t border-slate-800/80">
          <Button
            variant="ghost"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => onSave(minerForm)}
            disabled={saving}
            className="bg-purple-500 hover:bg-purple-600 text-white font-semibold rounded-xl text-xs"
          >
            {saving ? (
              <RefreshCw className="h-4 w-4 animate-spin mr-1.5" />
            ) : (
              <Save className="h-4 w-4 mr-1.5" />
            )}
            {minerForm.isNew ? 'Add Miner' : 'Save Changes'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

// ── Simple miners list tab ─────────────────────
function MinersTab() {
  const { miners, loading, refetch } = useMiners()
  const { sets } = useSets()

  const s4Miner = miners?.find(m => m.id === 'rollerminer_s4' || m.name?.toLowerCase() === 'rollerminer s4');

  const formatPowerTo3 = (gh: number): string => {
    if (gh >= 1_000_000_000) return `${(gh / 1_000_000_000).toFixed(3)} Eh/s`
    if (gh >= 1_000_000) return `${(gh / 1_000_000).toFixed(3)} Ph/s`
    if (gh >= 1_000) return `${(gh / 1_000).toFixed(3)} Th/s`
    if (gh >= 1) return `${gh.toFixed(3)} Gh/s`
    return `${(gh * 1000).toFixed(3)} Mh/s`
  }

  const [query, setQuery] = useState('')
  const [selectedSet, setSelectedSet] = useState<string>('')
  const [selectedRarity, setSelectedRarity] = useState<string>('')
  const [selectedCell, setSelectedCell] = useState<string>('')
  const [selectedSellable, setSelectedSellable] = useState<string>('')

  const [deleting, setDeleting] = useState<string | null>(null)
  const [saving, setSaving] = useState<string | null>(null)
  const { user } = useAuth()

  const [currentPage, setCurrentPage] = useState(1)
  const [editingPageVal, setEditingPageVal] = useState<number | null>(null)
  const [goToPageInput, setGoToPageInput] = useState('')
  const [selectedRarities, setSelectedRarities] = useState<Record<string, string>>({})
  const itemsPerPage = 100

  // Reset page to 1 when filters change
  useEffect(() => {
    setCurrentPage(1)
  }, [query, selectedSet, selectedRarity, selectedCell, selectedSellable])

  // Miner Edit/Create Form State (passed as initialData to MinerEditModal to eliminate input lag)
  const [minerForm, setMinerForm] = useState<any | null>(null)

  const raritiesList = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'unreal', 'legacy'] as const

  const openAddMiner = () => {
    setMinerForm({
      id: '',
      isNew: true,
      name: '',
      cell: 1,
      set_id: null,
      description: '',
      tags: [],
      sellable: true,
      rarities: {
        common: { power: null, bonus: null, market_id: null },
        uncommon: { power: null, bonus: null, market_id: null },
        rare: { power: null, bonus: null, market_id: null },
        epic: { power: null, bonus: null, market_id: null },
        legendary: { power: null, bonus: null, market_id: null },
        unreal: { power: null, bonus: null, market_id: null },
        legacy: { power: null, bonus: null, market_id: null },
      }
    })
  }

  const openEditMiner = (miner: any) => {
    setMinerForm({
      id: miner.id,
      isNew: false,
      name: miner.name,
      cell: miner.cell,
      set_id: miner.set_id ?? null,
      description: miner.description ?? '',
      tags: miner.tags ?? [],
      sellable: miner.sellable !== false,
      rarities: {
        common: { power: miner.common?.power ?? null, bonus: miner.common?.bonus ?? null, market_id: miner.common?.market_id ?? null },
        uncommon: { power: miner.uncommon?.power ?? null, bonus: miner.uncommon?.bonus ?? null, market_id: miner.uncommon?.market_id ?? null },
        rare: { power: miner.rare?.power ?? null, bonus: miner.rare?.bonus ?? null, market_id: miner.rare?.market_id ?? null },
        epic: { power: miner.epic?.power ?? null, bonus: miner.epic?.bonus ?? null, market_id: miner.epic?.market_id ?? null },
        legendary: { power: miner.legendary?.power ?? null, bonus: miner.legendary?.bonus ?? null, market_id: miner.legendary?.market_id ?? null },
        unreal: { power: miner.unreal?.power ?? null, bonus: miner.unreal?.bonus ?? null, market_id: miner.unreal?.market_id ?? null },
        legacy: { power: miner.legacy?.power ?? null, bonus: miner.legacy?.bonus ?? null, market_id: miner.legacy?.market_id ?? null },
      }
    })
  }

  const handleSaveMiner = async (updatedForm: any) => {
    if (!updatedForm) return
    const cleanedId = updatedForm.id.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_')
    if (!cleanedId) {
      alert('Please enter a valid unique Miner ID.')
      return
    }
    if (!updatedForm.name.trim()) {
      alert('Please enter a Miner Name.')
      return
    }

    setSaving(updatedForm.id)
    try {
      const updates: any = {
        name: updatedForm.name.trim(),
        cell: Number(updatedForm.cell),
        set_id: updatedForm.set_id || null,
        description: updatedForm.description?.trim() || '',
        tags: updatedForm.tags.map((t: string) => t.trim()).filter(Boolean),
        sellable: !!updatedForm.sellable,
        updated_at: new Date().toISOString(),
      }

      for (const r of raritiesList) {
        const item = updatedForm.rarities[r]
        updates[`${r}_power`] = item.power === null || item.power === '' || isNaN(Number(item.power)) ? null : Number(item.power)
        updates[`${r}_bonus`] = item.bonus === null || item.bonus === '' || isNaN(Number(item.bonus)) ? null : Number(item.bonus)
        updates[`${r}_market_id`] = item.market_id?.trim() || null
      }

      let error
      if (updatedForm.isNew) {
        // Double check uniqueness first
        const { data: existing } = await supabase.from('miners').select('id').eq('id', cleanedId).maybeSingle()
        if (existing) {
          throw new Error(`A miner with ID "${cleanedId}" already exists in the database. Please use a unique ID.`)
        }

        await adminMutate('insert', 'miners', {
          id: cleanedId,
          ...updates,
          created_at: new Date().toISOString()
        })
      } else {
        await adminMutate('update', 'miners', updates, { id: updatedForm.id })
      }

      await adminMutate('insert', 'change_history', {
        table_name: 'miners',
        action: updatedForm.isNew ? 'insert' : 'update',
        record_id: cleanedId,
        record_name: updatedForm.name,
        changes: updates,
        changed_by: user?.email,
      })

      refetch()
      setMinerForm(null)
      pushTableToSheets('miners').catch(err => console.error('[SHEETS] Background push failed for miners:', err))
    } catch (err: any) {
      alert(`Error saving miner: ${err.message}`)
    } finally {
      setSaving(null)
    }
  }

  const filtered = miners.filter(m => {
    const matchesSearch = !query ||
      m.name.toLowerCase().includes(query.toLowerCase()) ||
      m.id.toLowerCase().includes(query.toLowerCase()) ||
      (m.description && m.description.toLowerCase().includes(query.toLowerCase()))

    const matchesCell = !selectedCell || m.cell === Number(selectedCell)

    return matchesSearch && matchesCell
  })

  const paginatedMiners = filtered.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage)

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Soft-delete "${name}"? It will be hidden from users.`)) return
    setDeleting(id)
    try {
      await adminMutate('update', 'miners', { deleted_at: new Date().toISOString() }, { id })
      refetch()

      adminMutate('insert', 'change_history', {
        table_name: 'miners', action: 'delete',
        record_id: id, record_name: name, changed_by: user?.email,
      }).catch(err => console.error('Error logging delete to change_history:', err))

      pushTableToSheets('miners').catch(err => console.error('[SHEETS] Background push failed for miners:', err))
    } catch (err: any) {
      alert(`Error deleting miner: ${err.message}`)
    } finally {
      setDeleting(null)
    }
  }

  if (loading) return <Spinner size="lg" label="Loading miners..." className="py-12" />

  return (
    <div className="space-y-4">
      {/* Search and Filters panel */}
      <div className="flex flex-col gap-4 bg-slate-900/40 p-4 rounded-2xl border border-slate-800">
        <div className="flex flex-col md:flex-row gap-3 items-center justify-between">
          <div className="relative flex-1 w-full">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
            <input
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search miners by name..."
              className="w-full bg-[#0f0b17] border border-slate-800 rounded-xl text-sm text-white pl-10 pr-4 py-2.5 focus:outline-none focus:ring-1 focus:ring-purple-500/50 focus:border-purple-500"
            />
          </div>
          <div className="w-full md:w-36 shrink-0">
            <select
              value={selectedCell}
              onChange={e => setSelectedCell(e.target.value)}
              className="w-full bg-[#0f0b17] border border-slate-800 rounded-xl text-sm text-slate-300 px-3 py-2.5 focus:outline-none focus:ring-1 focus:ring-purple-500/50 focus:border-purple-500"
            >
              <option value="">All Cells</option>
              <option value="1">1 Cell</option>
              <option value="2">2 Cells</option>
            </select>
          </div>
          <div className="flex items-center gap-2 w-full md:w-auto shrink-0 justify-between">
            <Badge variant="default" className="bg-slate-800 px-3 py-1.5 border border-slate-800 text-slate-300 font-medium whitespace-nowrap">
              {filtered.length} of {miners.length} miners
            </Badge>
            <Button
              variant="primary"
              onClick={openAddMiner}
              icon={<Plus className="h-4 w-4" />}
              className="bg-purple-500 hover:bg-purple-600 text-white font-semibold rounded-xl text-xs px-4 py-2.5 flex items-center gap-1 shadow-md shadow-purple-500/10"
            >
              Add Miner
            </Button>
          </div>
        </div>
      </div>

      {/* Main Table View */}
      {filtered.length === 0 ? (
        <Card className="py-12 border-slate-800 bg-slate-900/10 text-center">
          <AlertTriangle className="h-8 w-8 text-slate-600 mx-auto mb-2" />
          <p className="text-slate-400 font-medium">No miners found matching your active filters.</p>
          <button onClick={() => { setQuery(''); setSelectedCell(''); }} className="mt-2 text-xs font-semibold text-purple-400 hover:underline">Clear all filters</button>
        </Card>
      ) : (
        <Card padding="none" className="border-slate-800 overflow-hidden shadow-2xl">
          <div className="overflow-y-auto max-h-[60vh]">
            <table className="w-full text-sm border-collapse">
              <thead className="sticky top-0 bg-[#161020] z-20 border-b border-slate-800 shadow-sm">
                <tr className="text-left text-xs text-slate-400 font-semibold uppercase tracking-wider bg-[#161020]">
                  <th className="py-3.5 px-4 bg-[#161020] border-b border-slate-800">Miner</th>
                  <th className="py-3.5 px-4 w-20 bg-[#161020] border-b border-slate-800">Cell</th>
                  <th className="py-3.5 px-4 bg-[#161020] border-b border-slate-800">Set</th>
                  <th className="py-3.5 px-4 bg-[#161020] border-b border-slate-800">Sellable</th>
                  <th className="py-3.5 px-4 bg-[#161020] border-b border-slate-800">Rarity</th>
                  <th className="py-3.5 px-4 w-24 text-right bg-[#161020] border-b border-slate-800">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/55 bg-[#0f0b17]/10">
                {paginatedMiners.map(miner => {
                  const verifiedRarities = raritiesList.filter(r => (miner as any)[r]?.power != null)
                  return (
                    <tr key={miner.id} className="hover:bg-slate-800/25 transition-all group border-b border-slate-800/40">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <img
                            src={`https://static.rollercoin.com/static/img/market/miners/${miner.id}.gif`}
                            alt=""
                            className="w-16 h-8 object-contain shrink-0 group-hover:scale-110 transition-transform duration-300"
                            referrerPolicy="no-referrer"
                            onError={e => { (e.target as HTMLImageElement).style.opacity = '0.3' }}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-white font-semibold font-display truncate text-sm">{miner.name}</span>
                            </div>
                            {miner.description && (
                              <p className="text-slate-400 text-xs line-clamp-1 italic max-w-sm mt-0.5" title={miner.description}>
                                {miner.description}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="text-slate-300 font-medium font-mono text-sm">
                          {miner.cell}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="text-slate-300 text-sm font-medium">
                          {miner.set_id ? (sets?.find(s => s.id === miner.set_id)?.name || miner.set_id) : (
                            <span className="text-slate-600 text-xs italic">—</span>
                          )}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className={`text-xs font-semibold ${miner.sellable !== false ? 'text-green-400' : 'text-slate-500'
                          }`}>
                          {miner.sellable !== false ? 'Yes' : 'No'}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs">
                        {(() => {
                          const activeRarity = selectedRarities[miner.id] || verifiedRarities[0]
                          const rData = activeRarity ? (miner as any)[activeRarity] : null
                          const power = rData?.power
                          const bonus = rData?.bonus

                          return (
                            <div className="flex flex-col gap-1.5 min-w-[160px]">
                              <div className="flex flex-wrap gap-2 items-center">
                                {verifiedRarities.map(r => {
                                  const getRarityDetails = (tier: string) => {
                                    switch (tier) {
                                      case 'common': return { level: 1, color: 'text-slate-400', label: 'C' }
                                      case 'uncommon': return { level: 2, color: 'text-green-400', label: 'U' }
                                      case 'rare': return { level: 3, color: 'text-blue-400', label: 'R' }
                                      case 'epic': return { level: 4, color: 'text-purple-400', label: 'E' }
                                      case 'legendary': return { level: 5, color: 'text-amber-400', label: 'L' }
                                      case 'unreal': return { level: 6, color: 'text-red-400', label: 'UN' }
                                      case 'legacy': return { level: 0, color: 'text-rose-300', label: 'LG' }
                                      default: return { level: 1, color: 'text-slate-400', label: 'C' }
                                    }
                                  }

                                  const details = getRarityDetails(r)
                                  const isSelected = activeRarity === r

                                  return (
                                    <button
                                      key={r}
                                      onClick={() => setSelectedRarities(prev => ({ ...prev, [miner.id]: r }))}
                                      className={`relative transition-all p-0 flex items-center justify-center ${isSelected
                                        ? 'opacity-100 scale-110 -translate-y-0.5 filter drop-shadow-[0_0_2.5px_rgba(168,85,247,0.45)] z-10'
                                        : 'opacity-40 hover:opacity-80'
                                        }`}
                                      title={`${r.toUpperCase()} tier - click to view details`}
                                    >
                                      <img
                                        src={r === 'legacy' ? RC.legacyIcon() : RC.rarityIcon(details.level)}
                                        alt={r}
                                        className="h-5 w-5 object-contain"
                                        referrerPolicy="no-referrer"
                                        onError={e => {
                                          (e.target as HTMLImageElement).style.opacity = '0';
                                          const parent = (e.target as HTMLImageElement).parentElement;
                                          if (parent && !parent.querySelector('.txt-fallback')) {
                                            const fallback = document.createElement('span');
                                            fallback.className = `txt-fallback text-[9px] font-bold font-sans ${details.color}`;
                                            fallback.innerText = details.label;
                                            parent.appendChild(fallback);
                                          }
                                        }}
                                      />
                                    </button>
                                  )
                                })}
                                {verifiedRarities.length === 0 && (
                                  <span className="text-slate-600 text-xs italic">No tiers configured</span>
                                )}
                              </div>

                              {activeRarity && rData && (
                                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300 mt-0.5">
                                  <span className="text-slate-200">{power != null ? formatPowerTo3(power) : '—'}</span>
                                  <span className="text-slate-600 text-[10px] select-none">•</span>
                                  <span className="text-purple-400">{bonus != null ? `+${bonus}%` : '—'}</span>
                                </div>
                              )}
                            </div>
                          )
                        })()}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => openEditMiner(miner)}
                            className="p-1.5 rounded-lg text-slate-450 hover:text-purple-400 hover:bg-purple-500/10 transition-colors"
                            title="Edit Miner"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(miner.id, miner.name)}
                            disabled={deleting === miner.id}
                            className="p-1.5 rounded-lg text-slate-450 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                            title="Delete Miner"
                          >
                            {deleting === miner.id ? (
                              <RefreshCw className="h-4 w-4 animate-spin" />
                            ) : (
                              <Trash2 className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {/* Pagination Controls */}
          {filtered.length > itemsPerPage && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-6 py-4 bg-[#141822] border-t border-slate-850">
              <span className="text-xs text-slate-400 font-medium">
                Showing <span className="text-white font-semibold">{Math.min(filtered.length, (currentPage - 1) * itemsPerPage + 1)}-{Math.min(filtered.length, currentPage * itemsPerPage)}</span> of <span className="text-white font-semibold">{filtered.length}</span> miners
              </span>
              <div className="flex items-center gap-1.5 self-end sm:self-auto">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                  className="p-1.5 h-7 w-7 flex items-center justify-center rounded-lg border border-slate-800 disabled:opacity-40 disabled:cursor-not-allowed bg-slate-900/50 text-slate-300 hover:bg-slate-800"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                {/* Generate direct page indicators */}
                <div className="flex items-center gap-1 px-1">
                  {Array.from({ length: Math.ceil(filtered.length / itemsPerPage) }).map((_, idx) => {
                    const pageVal = idx + 1;
                    if (
                      pageVal === 1 ||
                      pageVal === Math.ceil(filtered.length / itemsPerPage) ||
                      Math.abs(pageVal - currentPage) <= 1
                    ) {
                      return (
                        <button
                          key={pageVal}
                          onClick={() => setCurrentPage(pageVal)}
                          className={`min-w-[28px] h-7 px-1.5 rounded-lg text-xs font-semibold transition-all ${currentPage === pageVal
                            ? 'bg-purple-500 text-white'
                            : 'bg-slate-900/40 text-slate-400 hover:text-white border border-slate-800/85 hover:bg-slate-800/40'
                            }`}
                        >
                          {pageVal}
                        </button>
                      );
                    }
                    if (
                      (pageVal === 2 && currentPage > 3) ||
                      (pageVal === Math.ceil(filtered.length / itemsPerPage) - 1 && currentPage < Math.ceil(filtered.length / itemsPerPage) - 2)
                    ) {
                      if (editingPageVal === pageVal) {
                        return (
                          <input
                            key={pageVal}
                            type="text"
                            autoFocus
                            placeholder="#"
                            value={goToPageInput}
                            onChange={(e) => {
                              const val = e.target.value.replace(/[^0-9]/g, '');
                              setGoToPageInput(val);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                const pageNum = parseInt(goToPageInput, 10);
                                const maxPage = Math.ceil(filtered.length / itemsPerPage);
                                if (pageNum >= 1 && pageNum <= maxPage) {
                                  setCurrentPage(pageNum);
                                }
                                setEditingPageVal(null);
                              } else if (e.key === 'Escape') {
                                setEditingPageVal(null);
                              }
                            }}
                            onBlur={() => {
                              const pageNum = parseInt(goToPageInput, 10);
                              const maxPage = Math.ceil(filtered.length / itemsPerPage);
                              if (pageNum >= 1 && pageNum <= maxPage) {
                                setCurrentPage(pageNum);
                              }
                              setEditingPageVal(null);
                            }}
                            className="w-10 h-7 text-center rounded-lg bg-slate-950 border border-purple-500/80 text-xs text-white focus:outline-none focus:ring-1 focus:ring-purple-500 font-semibold font-mono"
                          />
                        );
                      }
                      return (
                        <button
                          key={pageVal}
                          onClick={() => {
                            setEditingPageVal(pageVal);
                            setGoToPageInput('');
                          }}
                          title="Click to enter page number"
                          className="min-w-[28px] h-7 px-1.5 rounded-lg text-xs font-semibold bg-slate-900/40 text-slate-400 hover:text-white border border-slate-800/85 hover:bg-slate-800/40 transition-all font-mono"
                        >
                          ...
                        </button>
                      );
                    }
                    return null;
                  })}
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={currentPage >= Math.ceil(filtered.length / itemsPerPage)}
                  onClick={() => setCurrentPage(prev => Math.min(Math.ceil(filtered.length / itemsPerPage), prev + 1))}
                  className="p-1.5 h-7 w-7 flex items-center justify-center rounded-lg border border-slate-800 disabled:opacity-40 disabled:cursor-not-allowed bg-slate-900/50 text-slate-300 hover:bg-slate-800"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* Miner Edit/Create Modal (Polished & Beautiful) */}
      <MinerEditModal
        open={minerForm !== null}
        onClose={() => setMinerForm(null)}
        onSave={handleSaveMiner}
        initialData={minerForm}
        saving={saving !== null}
        sets={sets}
        s4Miner={s4Miner}
      />

      <p className="text-xs text-slate-500 text-center font-sans mt-2">
        Deleted miners are soft-deleted: they are labeled as deactivated inside the database instead of physical record purging. Updates trigger automatic cloud Google Sheets propagation.
      </p>
    </div>
  )
}

function RarityBadgeSmall({ rarity }: { rarity: string }) {
  const colors: Record<string, string> = {
    common: 'text-slate-400', uncommon: 'text-green-400', rare: 'text-blue-400',
    epic: 'text-purple-400', legendary: 'text-amber-400', unreal: 'text-red-400', legacy: 'text-rose-300',
  }
  return (
    <span className={`text-[10px] font-medium ${colors[rarity] ?? 'text-slate-400'}`}>
      {rarity.charAt(0).toUpperCase()}
    </span>
  )
}

// ── Racks tab ─────────────────────────────────
function RacksTab() {
  const { racks, loading, refetch } = useRacks()
  const { sets } = useSets()
  const { user } = useAuth()
  const [deleting, setDeleting] = useState<string | null>(null)
  const [saving, setSaving] = useState<string | null>(null)
  const [query, setQuery] = useState('')

  // Rack Edit Form State
  const [rackForm, setRackForm] = useState<{
    id: string
    originalId?: string
    name: string
    slots: number
    bonus: number
    set_id: string | null
    isNew?: boolean
  } | null>(null)

  const openAddRack = () => {
    setRackForm({
      id: '',
      name: '',
      slots: 8,
      bonus: 0,
      set_id: null,
      isNew: true,
    })
  }

  const openEditRack = (rack: any) => {
    setRackForm({
      id: rack.id,
      originalId: rack.id,
      name: rack.name,
      slots: rack.slots,
      bonus: rack.bonus,
      set_id: rack.set_id ?? null,
      isNew: false,
    })
  }

  const handleSaveRack = async () => {
    if (!rackForm) return
    const nameTrimmed = rackForm.name.trim()
    if (!nameTrimmed) {
      alert('Rack Name is required.')
      return
    }

    const cleanedId = rackForm.id.trim()
    if (!cleanedId) {
      alert('Rack ID is required.')
      return
    }

    setSaving(rackForm.isNew ? 'new' : (rackForm.originalId || rackForm.id))
    try {
      const updates = {
        name: nameTrimmed,
        slots: Number(rackForm.slots),
        bonus: Number(rackForm.bonus),
        set_id: rackForm.set_id || null,
        updated_at: new Date().toISOString(),
      }

      if (rackForm.isNew) {
        // Double check uniqueness first
        const { data: existing } = await supabase.from('racks').select('id').eq('id', cleanedId).maybeSingle()
        if (existing) {
          throw new Error(`A rack with ID "${cleanedId}" already exists in the database. Please use a unique Rack ID.`)
        }

        await adminMutate('insert', 'racks', {
          id: cleanedId,
          ...updates,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
      } else {
        const originalId = rackForm.originalId || rackForm.id
        if (cleanedId !== originalId) {
          // Double check uniqueness of new ID
          const { data: existing } = await supabase.from('racks').select('id').eq('id', cleanedId).maybeSingle()
          if (existing) {
            throw new Error(`A rack with ID "${cleanedId}" already exists in the database. Please use a unique Rack ID.`)
          }
        }

        await adminMutate('update', 'racks', {
          id: cleanedId,
          ...updates,
        }, { id: originalId })
      }

      await adminMutate('insert', 'change_history', {
        table_name: 'racks',
        action: rackForm.isNew ? 'insert' : 'update',
        record_id: cleanedId,
        record_name: rackForm.name,
        changes: {
          id: cleanedId,
          ...updates
        },
        changed_by: user?.email,
      })
      refetch()
      setRackForm(null)
      pushTableToSheets('racks').catch(err => console.error('[SHEETS] Background push failed for racks:', err))
    } catch (err: any) {
      alert(`Error saving rack: ${err.message}`)
    } finally {
      setSaving(null)
    }
  }

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Soft-delete "${name}"?`)) return
    setDeleting(id)
    try {
      await adminMutate('update', 'racks', { deleted_at: new Date().toISOString() }, { id })
      refetch()

      adminMutate('insert', 'change_history', {
        table_name: 'racks', action: 'delete',
        record_id: id, record_name: name, changed_by: user?.email,
      }).catch(err => console.error('Error logging delete to change_history:', err))

      pushTableToSheets('racks').catch(err => console.error('[SHEETS] Background push failed for racks:', err))
    } catch (err: any) {
      alert(`Error deleting rack: ${err.message}`)
    } finally {
      setDeleting(null)
    }
  }

  const filtered = racks.filter(rack => {
    const q = query.toLowerCase().trim()
    if (!q) return true
    return rack.name.toLowerCase().includes(q)
  })

  if (loading) return <Spinner size="lg" label="Loading racks..." className="py-12" />

  return (
    <div className="space-y-4">
      <div className="flex flex-col md:flex-row gap-3 items-center justify-between bg-slate-900/45 p-4 rounded-2xl border border-slate-800/80">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
          <input
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search racks..."
            className="w-full bg-[#0f0b17] border border-slate-700/80 rounded-xl text-sm text-white pl-10 pr-4 py-2.5 focus:outline-none focus:ring-1 focus:ring-purple-500/50 focus:border-purple-500"
          />
        </div>
        <div className="flex items-center gap-2 w-full md:w-auto shrink-0 justify-between">
          <Badge variant="default" className="bg-slate-800 px-3 py-1.5 border border-slate-700/60 text-slate-300 font-medium whitespace-nowrap">
            {filtered.length} racks
          </Badge>
          <Button
            variant="primary"
            onClick={openAddRack}
            icon={<Plus className="h-4 w-4" />}
            className="bg-purple-500 hover:bg-purple-600 text-white font-semibold rounded-xl text-xs px-4 py-2.5 flex items-center gap-1 shadow-md shadow-purple-500/10"
          >
            Add Rack
          </Button>
        </div>
      </div>

      <Card padding="none" className="overflow-hidden">
        <div className="overflow-y-auto max-h-[60vh]">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-[#1a1328]">
              <tr className="border-b border-slate-700/50">
                <th className="text-left py-3 px-4 text-xs text-slate-400 font-semibold uppercase">Name</th>
                <th className="text-left py-3 px-4 text-xs text-slate-400 font-semibold uppercase border-l border-slate-800/50">Slots</th>
                <th className="text-left py-3 px-4 text-xs text-slate-400 font-semibold uppercase border-l border-slate-800/20">Bonus</th>
                <th className="text-left py-3 px-4 text-xs text-slate-400 font-semibold uppercase border-l border-slate-800/20">Set</th>
                <th className="py-3 px-4"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(rack => (
                <tr key={rack.id} className="border-b border-slate-700/30 hover:bg-slate-800/30">
                  <td className="py-2.5 px-4">
                    <div className="flex items-center gap-2">
                      <img
                        src={`https://static.rollercoin.com/static/img/market/racks/${rack.id}.png`}
                        alt=""
                        className="h-8 w-8 object-contain"
                        onError={e => { (e.target as HTMLImageElement).style.display = 'none' }}
                      />
                      <span className="text-white font-medium">{rack.name}</span>
                    </div>
                  </td>
                  <td className="py-2.5 px-4 text-slate-400 border-l border-slate-800/50">{rack.slots}</td>
                  <td className="py-2.5 px-4 text-purple-400 border-l border-slate-800/20">{rack.bonus > 0 ? `+${rack.bonus}%` : '—'}</td>
                  <td className="py-2.5 px-4 text-slate-300 border-l border-slate-800/20">
                    {rack.set_id
                      ? (sets.find(s => s.id === rack.set_id)?.name || rack.set_id)
                      : <span className="text-slate-600 text-xs">—</span>
                    }
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      onClick={() => openEditRack(rack)}
                      className="text-slate-500 hover:text-purple-400 transition-colors mr-3"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(rack.id, rack.name)}
                      disabled={deleting === rack.id}
                      className="text-slate-500 hover:text-red-400 transition-colors"
                    >
                      {deleting === rack.id ? (
                        <RefreshCw className="h-4 w-4 animate-spin" />
                      ) : (
                        <Trash2 className="h-4 w-4" />
                      )}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Rack Edit Modal */}
      <Modal
        open={rackForm !== null}
        onClose={() => setRackForm(null)}
        title={rackForm?.isNew ? "Add Rack" : "Edit Rack"}
        size="lg"
      >
        {rackForm && (
          <div className="space-y-4">
            <div className="flex flex-col md:flex-row gap-4 items-stretch">
              {/* Input Fields */}
              <div className="flex-1 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">Rack Name</label>
                    <input
                      type="text"
                      className="w-full bg-[#0a0710] border border-slate-700/80 rounded-xl text-sm text-white px-4 py-2.5 focus:outline-none focus:border-purple-500"
                      placeholder="Regular Rack 8"
                      value={rackForm.name}
                      onChange={e => {
                        const nameVal = e.target.value;
                        setRackForm(prev => prev ? {
                          ...prev,
                          name: nameVal
                        } : null);
                      }}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">Rack ID</label>
                    <input
                      type="text"
                      className="w-full bg-[#0a0710] border border-slate-700/80 rounded-xl text-sm px-4 py-2.5 font-mono text-white focus:outline-none focus:border-purple-500"
                      placeholder="5a4e4aca032ecc8ffe42ed81"
                      value={rackForm.id}
                      onChange={e => {
                        const val = e.target.value
                          .toLowerCase()
                          .replace(/[\s-]+/g, '_')
                          .replace(/[^a-z0-9_]/g, '');
                        setRackForm(prev => prev ? {
                          ...prev,
                          id: val
                        } : null);
                      }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">Slots</label>
                    <select
                      className="w-full bg-[#0a0710] border border-slate-700/80 rounded-xl text-sm text-white px-4 py-2.5 focus:outline-none focus:border-purple-500"
                      value={rackForm.slots}
                      onChange={e => setRackForm(prev => prev ? { ...prev, slots: Number(e.target.value) } : null)}
                    >
                      <option value={6}>6</option>
                      <option value={8}>8</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">Rack Bonus (%)</label>
                    <input
                      type="number"
                      step="any"
                      className="w-full bg-[#0a0710] border border-slate-700/80 rounded-xl text-sm text-white px-4 py-2.5 focus:outline-none focus:border-purple-500"
                      value={rackForm.bonus}
                      onChange={e => setRackForm(prev => prev ? { ...prev, bonus: parseFloat(e.target.value) || 0 } : null)}
                    />
                  </div>
                </div>
              </div>

              {/* Image Preview Panel on the right */}
              <div className="flex items-center justify-center shrink-0 w-full md:w-28 bg-[#0a0710] border border-slate-700/80 rounded-xl overflow-hidden relative p-1">
                {rackForm.id ? (
                  <>
                    <img
                      src={`https://static.rollercoin.com/static/img/market/racks/${rackForm.id}.png`}
                      alt="Rack Preview"
                      className="w-full h-full object-contain relative z-10 transition-all duration-200 min-h-[100px] scale-[1.3]"
                      referrerPolicy="no-referrer"
                      onError={e => {
                        (e.target as HTMLImageElement).style.opacity = '0';
                        const sibling = (e.target as HTMLImageElement).nextElementSibling as HTMLElement;
                        if (sibling) sibling.classList.remove('hidden');
                      }}
                      onLoad={e => {
                        (e.target as HTMLImageElement).style.opacity = '1';
                        const sibling = (e.target as HTMLImageElement).nextElementSibling as HTMLElement;
                        if (sibling) sibling.classList.add('hidden');
                      }}
                    />
                    <div className="hidden absolute inset-0 flex flex-col items-center justify-center text-slate-500 text-xs uppercase font-mono p-1 text-center font-semibold bg-[#0a0710]/95 z-20">
                      <span>No Image</span>
                    </div>
                  </>
                ) : (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-500 text-xs uppercase font-mono p-1 text-center font-semibold bg-[#0a0710]/95">
                    <span>No ID</span>
                  </div>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">Set Association</label>
              <select
                className="w-full bg-[#0a0710] border border-slate-700/80 rounded-xl text-sm text-white px-4 py-2.5 focus:outline-none focus:border-purple-500 animate-none"
                value={rackForm.set_id ?? ''}
                onChange={e => setRackForm(prev => prev ? { ...prev, set_id: e.target.value || null } : null)}
              >
                <option value="">-- No Set --</option>
                {sets.map(s => (
                  <option key={s.id} value={s.id}>{s.name} ({s.id})</option>
                ))}
              </select>
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
              <Button
                variant="ghost"
                onClick={() => setRackForm(null)}
                disabled={saving !== null}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleSaveRack}
                disabled={saving !== null}
                className="bg-purple-500 hover:bg-purple-600 text-white"
              >
                {saving !== null ? (
                  <RefreshCw className="h-4 w-4 animate-spin mr-1" />
                ) : (
                  <Save className="h-4 w-4 mr-1" />
                )}
                {rackForm.isNew ? "Add Rack" : "Save Changes"}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}

// ── Sets tab ─────────────────────────────────
function SetsTab() {
  const { sets, loading, refetch } = useSets()
  const { user } = useAuth()
  const [deleting, setDeleting] = useState<string | null>(null)
  const [saving, setSaving] = useState<string | null>(null)
  const [query, setQuery] = useState('')

  // Set Edit Form State
  const [setForm, setSetForm] = useState<{
    id: string
    name: string
    l1_miners: number | null
    l1_power: number | null
    l1_bonus: number | null
    l2_miners: number | null
    l2_power: number | null
    l2_bonus: number | null
    l3_miners: number | null
    l3_power: number | null
    l3_bonus: number | null
    l4_miners: number | null
    l4_power: number | null
    l4_bonus: number | null
    isNew?: boolean
  } | null>(null)

  const openAddSet = () => {
    setSetForm({
      id: '',
      name: '',
      l1_miners: null,
      l1_power: null,
      l1_bonus: null,
      l2_miners: null,
      l2_power: null,
      l2_bonus: null,
      l3_miners: null,
      l3_power: null,
      l3_bonus: null,
      l4_miners: null,
      l4_power: null,
      l4_bonus: null,
      isNew: true,
    })
  }

  const openEditSet = (item: any) => {
    setSetForm({
      id: item.id,
      name: item.name,
      l1_miners: item.l1_miners,
      l1_power: item.l1_power,
      l1_bonus: item.l1_bonus,
      l2_miners: item.l2_miners,
      l2_power: item.l2_power,
      l2_bonus: item.l2_bonus,
      l3_miners: item.l3_miners,
      l3_power: item.l3_power,
      l3_bonus: item.l3_bonus,
      l4_miners: item.l4_miners,
      l4_power: item.l4_power,
      l4_bonus: item.l4_bonus,
      isNew: false,
    })
  }

  const handleSaveSet = async () => {
    if (!setForm) return
    const nameTrimmed = setForm.name.trim()
    if (!nameTrimmed) {
      alert('Set Name is required.')
      return
    }

    let cleanedId = setForm.id.trim()
    if (setForm.isNew && !cleanedId) {
      cleanedId = nameTrimmed
        .toLowerCase()
        .replace(/[\s-]+/g, '_')
        .replace(/[^a-z0-9_]/g, '')
    }

    if (!cleanedId) {
      alert('Set ID is required.')
      return
    }

    setSaving(setForm.isNew ? 'new' : setForm.id)
    try {
      const updates = {
        name: nameTrimmed,
        l1_miners: setForm.l1_miners === null || setForm.l1_miners === '' as any ? null : Number(setForm.l1_miners),
        l1_power: setForm.l1_power === null || setForm.l1_power === '' as any ? null : Number(setForm.l1_power),
        l1_bonus: setForm.l1_bonus === null || setForm.l1_bonus === '' as any ? null : Number(setForm.l1_bonus),
        l2_miners: setForm.l2_miners === null || setForm.l2_miners === '' as any ? null : Number(setForm.l2_miners),
        l2_power: setForm.l2_power === null || setForm.l2_power === '' as any ? null : Number(setForm.l2_power),
        l2_bonus: setForm.l2_bonus === null || setForm.l2_bonus === '' as any ? null : Number(setForm.l2_bonus),
        l3_miners: setForm.l3_miners === null || setForm.l3_miners === '' as any ? null : Number(setForm.l3_miners),
        l3_power: setForm.l3_power === null || setForm.l3_power === '' as any ? null : Number(setForm.l3_power),
        l3_bonus: setForm.l3_bonus === null || setForm.l3_bonus === '' as any ? null : Number(setForm.l3_bonus),
        l4_miners: setForm.l4_miners === null || setForm.l4_miners === '' as any ? null : Number(setForm.l4_miners),
        l4_power: setForm.l4_power === null || setForm.l4_power === '' as any ? null : Number(setForm.l4_power),
        l4_bonus: setForm.l4_bonus === null || setForm.l4_bonus === '' as any ? null : Number(setForm.l4_bonus),
        updated_at: new Date().toISOString(),
      }

      if (setForm.isNew) {
        // Double check uniqueness first
        const { data: existing } = await supabase.from('sets').select('id').eq('id', cleanedId).maybeSingle()
        if (existing) {
          throw new Error(`A set with ID "${cleanedId}" already exists in the database. Please use a unique ID.`)
        }

        await adminMutate('insert', 'sets', {
          id: cleanedId,
          ...updates,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
      } else {
        await adminMutate('update', 'sets', updates, { id: setForm.id })
      }

      await adminMutate('insert', 'change_history', {
        table_name: 'sets',
        action: setForm.isNew ? 'insert' : 'update',
        record_id: cleanedId,
        record_name: setForm.name,
        changes: updates,
        changed_by: user?.email,
      })
      refetch()
      setSetForm(null)
      pushTableToSheets('sets').catch(err => console.error('[SHEETS] Background push failed for sets:', err))
    } catch (err: any) {
      alert(`Error saving set: ${err.message}`)
    } finally {
      setSaving(null)
    }
  }

  const filtered = sets.filter(s =>
    !query || s.name.toLowerCase().includes(query.toLowerCase())
  )

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Soft-delete set "${name}"?`)) return
    setDeleting(id)
    try {
      await adminMutate('update', 'sets', { deleted_at: new Date().toISOString() }, { id })
      refetch()

      adminMutate('insert', 'change_history', {
        table_name: 'sets', action: 'delete',
        record_id: id, record_name: name, changed_by: user?.email,
      }).catch(err => console.error('Error logging delete to change_history:', err))

      pushTableToSheets('sets').catch(err => console.error('[SHEETS] Background push failed for sets:', err))
    } catch (err: any) {
      alert(`Error deleting set: ${err.message}`)
    } finally {
      setDeleting(null)
    }
  }

  if (loading) return <Spinner size="lg" label="Loading sets..." className="py-12" />

  return (
    <div className="space-y-4">
      <div className="flex flex-col md:flex-row gap-3 items-center justify-between bg-slate-900/45 p-4 rounded-2xl border border-slate-800/80">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
          <input
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search sets..."
            className="w-full bg-[#0f0b17] border border-slate-700/80 rounded-xl text-sm text-white pl-10 pr-4 py-2.5 focus:outline-none focus:ring-1 focus:ring-purple-500/50 focus:border-purple-500"
          />
        </div>
        <div className="flex items-center gap-2 w-full md:w-auto shrink-0 justify-between">
          <Badge variant="default" className="bg-slate-800 px-3 py-1.5 border border-slate-700/60 text-slate-300 font-medium whitespace-nowrap">
            {filtered.length} sets
          </Badge>
          <Button
            variant="primary"
            onClick={openAddSet}
            icon={<Plus className="h-4 w-4" />}
            className="bg-purple-500 hover:bg-purple-600 text-white font-semibold rounded-xl text-xs px-4 py-2.5 flex items-center gap-1 shadow-md shadow-purple-500/10"
          >
            Add Set
          </Button>
        </div>
      </div>

      <Card padding="none" className="overflow-hidden">
        <div className="overflow-y-auto max-h-[60vh]">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-[#1a1328]">
              <tr className="border-b border-slate-700/50">
                <th className="text-left py-3 px-4 text-xs text-slate-400 font-semibold uppercase">Set Name</th>
                <th className="text-left py-3 px-4 text-xs text-slate-400 font-semibold uppercase border-l border-slate-800/50">Level 1</th>
                <th className="text-left py-3 px-4 text-xs text-slate-400 font-semibold uppercase border-l border-slate-800/20">Level 2</th>
                <th className="text-left py-3 px-4 text-xs text-slate-400 font-semibold uppercase border-l border-slate-800/20">Level 3</th>
                <th className="text-left py-3 px-4 text-xs text-slate-400 font-semibold uppercase border-l border-slate-800/20">Level 4</th>
                <th className="py-3 px-4"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(item => {
                const hasL1 = (item.l1_miners ?? 0) !== 0 || (item.l1_power ?? 0) !== 0 || (item.l1_bonus ?? 0) !== 0
                const hasL2 = (item.l2_miners ?? 0) !== 0 || (item.l2_power ?? 0) !== 0 || (item.l2_bonus ?? 0) !== 0
                const hasL3 = (item.l3_miners ?? 0) !== 0 || (item.l3_power ?? 0) !== 0 || (item.l3_bonus ?? 0) !== 0
                const hasL4 = (item.l4_miners ?? 0) !== 0 || (item.l4_power ?? 0) !== 0 || (item.l4_bonus ?? 0) !== 0

                return (
                  <tr key={item.id} className="border-b border-slate-700/30 hover:bg-slate-800/30">
                    <td className="py-2.5 px-4 font-normal text-white">{item.name}</td>

                    {/* Level 1 Tier */}
                    <td className="py-2.5 px-4 border-l border-slate-800/50 text-xs">
                      {hasL1 && (
                        <>
                          {item.l1_miners ? (
                            <div className="font-semibold text-slate-300">
                              {item.l1_miners} Miner{item.l1_miners > 1 ? 's' : ''}
                            </div>
                          ) : null}
                          {item.l1_power ? (
                            <div className="text-xs text-slate-500 font-mono">
                              {item.l1_power.toLocaleString()} Gh/s
                            </div>
                          ) : null}
                          {item.l1_bonus ? (
                            <div className="text-xs text-purple-400 font-medium font-mono">
                              +{item.l1_bonus}%
                            </div>
                          ) : null}
                        </>
                      )}
                    </td>

                    {/* Level 2 Tier */}
                    <td className="py-2.5 px-4 text-xs border-l border-slate-800/20">
                      {hasL2 && (
                        <>
                          {item.l2_miners ? (
                            <div className="font-semibold text-slate-300">
                              {item.l2_miners} Miner{item.l2_miners > 1 ? 's' : ''}
                            </div>
                          ) : null}
                          {item.l2_power ? (
                            <div className="text-xs text-slate-500 font-mono">
                              {item.l2_power.toLocaleString()} Gh/s
                            </div>
                          ) : null}
                          {item.l2_bonus ? (
                            <div className="text-xs text-purple-400 font-medium font-mono">
                              +{item.l2_bonus}%
                            </div>
                          ) : null}
                        </>
                      )}
                    </td>

                    {/* Level 3 Tier */}
                    <td className="py-2.5 px-4 text-xs border-l border-slate-800/20">
                      {hasL3 && (
                        <>
                          {item.l3_miners ? (
                            <div className="font-semibold text-slate-300">
                              {item.l3_miners} Miner{item.l3_miners > 1 ? 's' : ''}
                            </div>
                          ) : null}
                          {item.l3_power ? (
                            <div className="text-xs text-slate-500 font-mono">
                              {item.l3_power.toLocaleString()} Gh/s
                            </div>
                          ) : null}
                          {item.l3_bonus ? (
                            <div className="text-xs text-purple-400 font-medium font-mono">
                              +{item.l3_bonus}%
                            </div>
                          ) : null}
                        </>
                      )}
                    </td>

                    {/* Level 4 Tier */}
                    <td className="py-2.5 px-4 text-xs border-l border-slate-800/20">
                      {hasL4 && (
                        <>
                          {item.l4_miners ? (
                            <div className="font-semibold text-slate-300">
                              {item.l4_miners} Miner{item.l4_miners > 1 ? 's' : ''}
                            </div>
                          ) : null}
                          {item.l4_power ? (
                            <div className="text-xs text-slate-500 font-mono">
                              {item.l4_power.toLocaleString()} Gh/s
                            </div>
                          ) : null}
                          {item.l4_bonus ? (
                            <div className="text-xs text-purple-400 font-medium font-mono">
                              +{item.l4_bonus}%
                            </div>
                          ) : null}
                        </>
                      )}
                    </td>

                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <button
                        onClick={() => openEditSet(item)}
                        className="text-slate-500 hover:text-purple-400 transition-colors mr-3"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(item.id, item.name)}
                        disabled={deleting === item.id}
                        className="text-slate-500 hover:text-red-400 transition-colors"
                      >
                        {deleting === item.id
                          ? <RefreshCw className="h-4 w-4 animate-spin" />
                          : <Trash2 className="h-4 w-4" />
                        }
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Set Edit Modal */}
      <Modal
        open={setForm !== null}
        onClose={() => setSetForm(null)}
        title={setForm?.isNew ? "Add Miner Set" : "Edit Miner Set"}
        size="lg"
      >
        {setForm && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">Set Name</label>
                <input
                  type="text"
                  className="w-full bg-[#0a0710] border border-slate-700/80 rounded-xl text-sm text-white px-4 py-2.5 focus:outline-none focus:border-purple-500"
                  placeholder="Season 1: Retro"
                  value={setForm.name}
                  onChange={e => {
                    const nameVal = e.target.value;
                    setSetForm(prev => {
                      if (!prev) return null;
                      const autoGenId = (val: string) => {
                        return val
                          .toLowerCase()
                          .trim()
                          .replace(/[\s-]+/g, '_')
                          .replace(/[^a-z0-9_]/g, '');
                      };
                      return {
                        ...prev,
                        name: nameVal,
                        id: prev.isNew ? autoGenId(nameVal) : prev.id
                      };
                    });
                  }}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">Set ID (slug)</label>
                <input
                  type="text"
                  disabled={true}
                  className="w-full bg-[#0a0710] border border-slate-800 opacity-60 text-slate-400 rounded-xl text-sm px-4 py-2.5 font-mono cursor-not-allowed"
                  placeholder="season1_retro"
                  value={setForm.id}
                />
              </div>
            </div>

            {/* Level configurations in 2x2 grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {([1, 2, 3, 4] as const).map(lvl => {
                const minersKey = `l${lvl}_miners` as const
                const powerKey = `l${lvl}_power` as const
                const bonusKey = `l${lvl}_bonus` as const

                return (
                  <div key={lvl} className="border border-slate-700/50 bg-slate-800/10 rounded-xl p-3 space-y-2.5">
                    <h4 className="text-xs font-bold text-purple-400 uppercase tracking-wide">Level {lvl} Configuration</h4>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-1">Miners Count</label>
                        <input
                          type="number"
                          className="w-full bg-[#0f0b17] border border-slate-700 rounded-lg text-xs text-white px-2 py-1.5 focus:outline-none"
                          value={setForm[minersKey] ?? ''}
                          onChange={e => {
                            const val = e.target.value === '' ? null : parseInt(e.target.value)
                            setSetForm(prev => ({ ...prev!, [minersKey]: val }))
                          }}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-1">Power (Gh/s)</label>
                        <input
                          type="number"
                          className="w-full bg-[#0f0b17] border border-slate-700 rounded-lg text-xs text-white px-2 py-1.5 focus:outline-none"
                          value={setForm[powerKey] ?? ''}
                          onChange={e => {
                            const val = e.target.value === '' ? null : parseFloat(e.target.value)
                            setSetForm(prev => ({ ...prev!, [powerKey]: val }))
                          }}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-1">Bonus (%)</label>
                        <input
                          type="number"
                          step="any"
                          className="w-full bg-[#0f0b17] border border-slate-700 rounded-lg text-xs text-white px-2 py-1.5 focus:outline-none"
                          value={setForm[bonusKey] ?? ''}
                          onChange={e => {
                            const val = e.target.value === '' ? null : parseFloat(e.target.value)
                            setSetForm(prev => ({ ...prev!, [bonusKey]: val }))
                          }}
                        />
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
              <Button
                variant="ghost"
                onClick={() => setSetForm(null)}
                disabled={saving !== null}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleSaveSet}
                disabled={saving !== null}
                className="bg-purple-500 hover:bg-purple-600 text-white"
              >
                {saving !== null ? (
                  <RefreshCw className="h-4 w-4 animate-spin mr-1" />
                ) : (
                  <Save className="h-4 w-4 mr-1" />
                )}
                {setForm.isNew ? "Create Set" : "Save Changes"}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}

// ── Deleted tab ───────────────────────────────
function DeletedTab() {
  const [deletedMiners, setDeletedMiners] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  const fetchDeleted = async () => {
    setLoading(true)
    const { data } = await supabase.from('miners').select('*').not('deleted_at', 'is', null).order('deleted_at', { ascending: false })
    if (data) setDeletedMiners(data)
    setLoading(false)
  }

  useEffect(() => { fetchDeleted() }, [])

  const handleRestore = async (id: string, name: string) => {
    if (!confirm(`Restore "${name}"?`)) return
    try {
      await adminMutate('update', 'miners', { deleted_at: null }, { id })
      fetchDeleted()
      pushTableToSheets('miners').catch(err => console.error(err))
    } catch (err: any) {
      alert(`Error: ${err.message}`)
    }
  }

  if (loading) return <Spinner size="lg" label="Loading deleted items..." className="py-12" />

  return (
    <div className="space-y-4">
      <h3 className="font-display font-semibold text-white">Deleted Miners</h3>
      <Card padding="none">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#1a1328]">
              <tr className="border-b border-slate-700/50">
                <th className="text-left py-3 px-4 text-xs text-slate-400 font-semibold uppercase">Name</th>
                <th className="text-left py-3 px-4 text-xs text-slate-400 font-semibold uppercase">Deleted At</th>
                <th className="text-right py-3 px-4"></th>
              </tr>
            </thead>
            <tbody>
              {deletedMiners.length === 0 ? (
                <tr><td colSpan={3} className="py-8 text-center text-slate-500">No deleted miners found.</td></tr>
              ) : (
                deletedMiners.map(m => (
                  <tr key={m.id} className="border-b border-slate-700/30">
                    <td className="py-2.5 px-4 text-white">{m.name}</td>
                    <td className="py-2.5 px-4 text-slate-400">{new Date(m.deleted_at).toLocaleString()}</td>
                    <td className="py-2.5 px-4 text-right">
                      <Button size="sm" variant="outline" onClick={() => handleRestore(m.id, m.name)} icon={<RefreshCw className="h-3 w-3" />}>
                        Restore
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <p className="text-xs text-slate-500 text-center font-sans mt-2">
        Restoring a miner will immediately make it active again and trigger a sync to Google Sheets.
      </p>
    </div>
  )
}

// ── Main Admin Dashboard ──────────────────────
export default function AdminDashboard() {
  const navigate = useNavigate()
  const { user, signOut } = useAuth()
  const [tab, setTab] = useState<Tab>('overview')

  const { miners } = useMiners()
  const { racks } = useRacks()
  const { sets } = useSets()

  const TABS: { id: Tab; label: string; icon: React.ElementType }[] = [
    { id: 'overview', label: 'Overview', icon: Database },
    { id: 'miners', label: 'Miners', icon: Zap },
    { id: 'rc-import', label: 'RollerCoin Import', icon: Database },
    { id: 'racks', label: 'Racks', icon: Grid },
    { id: 'sets', label: 'Sets', icon: Layers },
    { id: 'blocks', label: 'Block Settings', icon: Settings },
    { id: 'history', label: 'History', icon: History },
    { id: 'deleted', label: 'Deleted', icon: Trash2 },
  ]

  const handleSignOut = async () => {
    await signOut()
    navigate('/admin/login')
  }

  return (
    <div className="min-h-screen bg-[#0f0b17]">
      {/* Top bar */}
      <header className="sticky top-0 z-40 bg-[#1a1328]/90 backdrop-blur-md border-b border-slate-700/50 px-6 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded-lg bg-purple-500/20 border border-purple-500/30 flex items-center justify-center">
            <Zap className="h-4 w-4 text-purple-400" />
          </div>
          <span className="font-display font-bold text-white">
            Roller<span className="text-purple-400">Toolkit</span>
            <span className="text-slate-400 font-normal text-sm ml-2">Admin</span>
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-400 hidden sm:block">{user?.email}</span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate('/')}
          >
            View Site
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleSignOut}
            icon={<LogOut className="h-4 w-4" />}
          >
            Sign Out
          </Button>
        </div>
      </header>

      <div className="max-w-7xl mx-auto p-6 space-y-6">
        {/* Tab navigation */}
        <div className="flex flex-wrap gap-2">
          {TABS.map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium border transition-all ${tab === t.id
                ? 'bg-purple-500/15 border-purple-500/30 text-purple-400'
                : 'bg-transparent border-slate-700 text-slate-400 hover:text-white hover:border-slate-600'
                }`}
            >
              <t.icon className="h-4 w-4" />
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab content */}
        <motion.div
          key={tab}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
        >
          {tab === 'blocks' && <BlockSettingsTab />}
          {tab === 'history' && <HistoryTab />}
          {tab === 'miners' && <MinersTab />}
          {tab === 'rc-import' && <RcCollectionImport />}
          {tab === 'deleted' && <DeletedTab />}
          {tab === 'overview' && (
            <OverviewTab
              minerCount={miners.length}
              rackCount={racks.length}
              setCount={sets.length}
            />
          )}
          {tab === 'racks' && <RacksTab />}
          {tab === 'sets' && <SetsTab />}
        </motion.div>
      </div>
    </div>
  )
}
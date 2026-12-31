import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Save, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { adminMutate } from '../lib/adminApi'
import { pushTableToSheets } from '../lib/sheets'
import { reloadCurrencies, type CurrencyTableRow } from '../lib/currencyLoader'
import { useAuth } from '../context/AuthContext'
import { RC } from '../lib/utils'
import { Card } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { Spinner } from '../components/ui/Spinner'
import { ErrorState } from '../components/ui/ErrorState'

/** one currency as typed in the table (every field text, so half-typed numbers stay) */
interface Draft {
  id: string; isNew: boolean; name: string; symbol: string; in_game: boolean; decimals: string; rc_code: string; scale: string
  min_withdraw: string; binance: string; coingecko: string; usd_price: string; aliases: string; color: string
}

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v))
const toDraft = (r: CurrencyTableRow): Draft => ({
  id: r.id, isNew: false, name: text(r.name), symbol: text(r.symbol), in_game: !!r.in_game, decimals: text(r.decimals),
  rc_code: text(r.rc_code), scale: text(r.scale), min_withdraw: text(r.min_withdraw), binance: text(r.binance),
  coingecko: text(r.coingecko), usd_price: text(r.usd_price), aliases: text(r.aliases), color: text(r.color),
})
const EMPTY: Draft = { id: '', isNew: true, name: '', symbol: '', in_game: false, decimals: '4', rc_code: '', scale: '', min_withdraw: '', binance: '', coingecko: '', usd_price: '', aliases: '', color: '' }

const num = (v: string) => { const n = parseFloat(v.replace(/,/g, '')); return v.trim() === '' || !Number.isFinite(n) ? null : n }

/** what's wrong with a currency (null: it can be saved) */
function problem(d: Draft, all: Draft[]): string | null {
  const id = d.id.trim().toLowerCase()
  if (!/^[a-z0-9_]+$/.test(id)) return 'Key: lowercase letters, numbers or _ only'
  if (all.filter(x => x.id.trim().toLowerCase() === id).length > 1) return `Key "${id}" is used twice`
  if (!d.symbol.trim()) return 'Symbol is empty'
  const decimals = num(d.decimals)
  if (decimals === null || decimals < 0 || decimals > 12) return 'Decimals: 0 to 12'
  const scale = num(d.scale)
  if (scale === null || scale <= 0) return 'Scale must be above 0'
  if (!d.rc_code.trim()) return 'RollerCoin code is empty'
  return null
}

const COLUMNS: [keyof Draft, string, string, string][] = [
  // field, header, placeholder, width
  ['name', 'Name', 'Bitcoin', 'w-28'],
  ['symbol', 'Symbol', 'BTC', 'w-20'],
  ['decimals', 'Decimals', '8', 'w-16'],
  ['rc_code', 'RollerCoin code', 'SAT', 'w-32'],
  ['scale', 'Scale', '10000000000', 'w-32'],
  ['min_withdraw', 'Min withdraw', '—', 'w-24'],
  ['binance', 'Binance', 'BTCUSDT', 'w-28'],
  ['coingecko', 'CoinGecko', 'bitcoin', 'w-36'],
  ['usd_price', 'Fixed USD', '—', 'w-20'],
  ['aliases', 'Aliases', 'matic', 'w-24'],
]
const INPUT = 'bg-tint-0a0710 border border-slate-700/80 rounded-lg text-xs text-white px-2 py-1.5 focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500/20'

/** Admin: the site's currency list (the "currencies" table). Adding a currency here is all a new RollerCoin one needs. */
export function CurrenciesTab() {
  const { user } = useAuth()
  const [rows, setRows] = useState<Draft[] | null>(null)
  const [saved, setSaved] = useState<string>('')   // the list as last loaded, to tell whether something changed
  const [removed, setRemoved] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const load = async () => {
    setError(null)
    const { data, error } = await supabase.from('currencies').select('*').order('sort_order', { ascending: true })
    if (error) { setError(error.message); return }
    const drafts = (data as CurrencyTableRow[]).map(toDraft)
    setRows(drafts); setSaved(JSON.stringify(drafts)); setRemoved([])
  }
  useEffect(() => { void load() }, [])

  if (error) return <ErrorState title="Could not load the currencies" message={`${error} (run the latest supabase/schema.sql)`} onRetry={load} />
  if (!rows) return <Spinner size="lg" label="Loading currencies..." className="py-12" />

  const changed = removed.length > 0 || JSON.stringify(rows) !== saved
  const problems = rows.map(d => problem(d, rows))
  const firstProblem = problems.findIndex(Boolean)

  const set = (i: number, patch: Partial<Draft>) => setRows(rows.map((d, j) => (j === i ? { ...d, ...patch } : d)))
  const move = (i: number, by: number) => {
    const j = i + by
    if (j < 0 || j >= rows.length) return
    const next = [...rows];[next[i], next[j]] = [next[j], next[i]]
    setRows(next)
  }
  const remove = (i: number) => {
    const d = rows[i]
    if (!d.isNew && !confirm(`Delete ${d.symbol || d.id}? Its block rewards and block times are deleted with it when you save.`)) return
    if (!d.isNew) setRemoved([...removed, d.id])
    setRows(rows.filter((_, j) => j !== i))
  }

  const save = async () => {
    if (firstProblem >= 0) return
    setSaving(true); setMessage(null)
    try {
      const now = new Date().toISOString()
      const upserts = rows.map((d, i) => ({
        id: d.id.trim().toLowerCase(), name: d.name.trim() || d.symbol.trim().toUpperCase(), symbol: d.symbol.trim().toUpperCase(),
        in_game: d.in_game, decimals: Math.round(num(d.decimals)!), sort_order: i + 1, rc_code: d.rc_code.trim(), scale: num(d.scale),
        min_withdraw: num(d.min_withdraw), binance: d.binance.trim().toUpperCase() || null, coingecko: d.coingecko.trim().toLowerCase() || null,
        usd_price: num(d.usd_price), aliases: d.aliases.split(',').map(s => s.trim().toLowerCase()).filter(Boolean).join(','),
        color: d.color.trim() || null, updated_at: now,
      }))
      for (const id of removed) await adminMutate('delete', 'currencies', undefined, { id })
      await adminMutate('upsert', 'currencies', upserts, { onConflict: 'id' })
      await adminMutate('insert', 'change_history', {
        table_name: 'currencies', action: 'update', record_id: 'all', record_name: 'Currencies',
        changes: { currencies: upserts.map(u => u.id), removed }, changed_by: user?.email,
      })
      await load()
      await reloadCurrencies()   // the site's own list, now
      setMessage({ ok: true, text: 'Saved. Pushing to Google Sheets…' })
      const pushed = await pushTableToSheets('currencies')
      setMessage(pushed ? { ok: true, text: 'Saved and pushed to Google Sheets.' } : { ok: false, text: 'Saved, but the Google Sheets push failed (is a Currencies sheet linked on the Overview tab?).' })
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Saving failed.' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-3">
      <Card>
        <p className="text-xs leading-relaxed text-slate-400">
          The site&apos;s currencies, in the order they show. A new RollerCoin currency needs a <b className="text-slate-200">Key</b> (lowercase),
          its <b className="text-slate-200">Symbol</b>, its <b className="text-slate-200">RollerCoin code</b> (the <code>currency</code> in the
          league stats response, e.g. SAT, ETH_SMALL) and the <b className="text-slate-200">Scale</b> (how many of that code make one coin,
          e.g. 10000000000 for SAT). Binance and CoinGecko give the USD price (in-game currencies have none). Then fill in its block
          rewards and times, or let the collector do it on its next run.
        </p>
      </Card>

      <Card padding="none">
        <div className="overflow-x-auto rounded-2xl">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-700/50 bg-tint-130d1f/40 text-left text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <th className="sticky left-0 z-10 bg-tint-130d1f px-3 py-3">Key</th>
                <th className="px-2 py-3 text-center">In-game</th>
                {COLUMNS.map(([field, title]) => <th key={field} className="px-2 py-3">{title}</th>)}
                <th className="px-2 py-3">Color</th>
                <th className="px-2 py-3" />
              </tr>
            </thead>
            <tbody>
              {rows.map((d, i) => (
                <tr key={i} className={`border-b border-slate-700/20 ${problems[i] ? 'bg-red-500/5' : ''}`} title={problems[i] ?? undefined}>
                  <td className="sticky left-0 z-10 bg-tint-1a1328 px-3 py-2">
                    <div className="flex items-center gap-2">
                      {d.symbol && <img src={RC.currencyIcon(d.symbol)} alt="" className="h-5 w-5 shrink-0 object-contain" referrerPolicy="no-referrer" onError={e => { (e.target as HTMLImageElement).style.visibility = 'hidden' }} />}
                      {d.isNew
                        ? <input value={d.id} onChange={e => set(i, { id: e.target.value })} placeholder="btc" className={`${INPUT} w-20 font-mono`} />
                        : <span className="font-mono text-slate-200">{d.id}</span>}
                    </div>
                  </td>
                  <td className="px-2 py-2 text-center">
                    <input type="checkbox" checked={d.in_game} onChange={e => set(i, { in_game: e.target.checked })} className="h-3.5 w-3.5 accent-purple-400" />
                  </td>
                  {COLUMNS.map(([field, , placeholder, width]) => (
                    <td key={field} className="px-2 py-2">
                      <input value={d[field] as string} placeholder={placeholder} onChange={e => set(i, { [field]: e.target.value })} className={`${INPUT} ${width} font-mono`} />
                    </td>
                  ))}
                  <td className="px-2 py-2">
                    <div className="flex items-center gap-1.5">
                      <input type="color" value={/^#[0-9a-f]{6}$/i.test(d.color) ? d.color : '#7c3aed'} onChange={e => set(i, { color: e.target.value })} className="h-7 w-7 cursor-pointer rounded border border-slate-700 bg-transparent" />
                      <input value={d.color} placeholder="#7c3aed" onChange={e => set(i, { color: e.target.value })} className={`${INPUT} w-20 font-mono`} />
                    </div>
                  </td>
                  <td className="px-2 py-2">
                    <div className="flex items-center gap-1 text-slate-400">
                      <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="rounded p-1 hover:bg-slate-800 hover:text-white disabled:opacity-30" title="Move up"><ArrowUp className="h-3.5 w-3.5" /></button>
                      <button type="button" onClick={() => move(i, 1)} disabled={i === rows.length - 1} className="rounded p-1 hover:bg-slate-800 hover:text-white disabled:opacity-30" title="Move down"><ArrowDown className="h-3.5 w-3.5" /></button>
                      <button type="button" onClick={() => remove(i)} className="rounded p-1 hover:bg-red-500/15 hover:text-red-400" title="Delete"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setRows([...rows, { ...EMPTY }])}>Add Currency</Button>
        {changed && <Button variant="outline" size="sm" onClick={() => void load()}>Cancel</Button>}
        {changed && (
          <Button size="sm" loading={saving} disabled={firstProblem >= 0} icon={<Save className="h-3.5 w-3.5" />} onClick={() => void save()}
            className="bg-purple-500 text-white hover:bg-purple-600">Save</Button>
        )}
        {firstProblem >= 0 && <span className="text-xs text-red-400">Row {firstProblem + 1}: {problems[firstProblem]}</span>}
        {message && <span className={`text-xs ${message.ok ? 'text-emerald-400' : 'text-red-400'}`}>{message.text}</span>}
      </div>
    </div>
  )
}

import { useMemo, useState } from 'react'
import { Upload, CheckCircle, AlertTriangle, Info } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { adminMutate } from '../lib/adminApi'
import { pushTableToSheets } from '../lib/sheets'
import { Card } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { Spinner } from '../components/ui/Spinner'
import { RarityIcon, RARITY_LABEL } from '../components/RarityIcon'
import { useMiners } from '../hooks/useMiners'
import { RC } from '../lib/utils'
import { PART_IDS, PART_LABELS, RARITY_LABELS } from '../constants'
import { parseRecipes, sameRecipe, type ParsedRecipe } from '../lib/rcRecipes'
import { ImportPreview, type PreviewItem } from './ImportPreview'
import type { MergeRecipe } from '../types'
import { RcFetchButton } from '../components/RcFetchButton'

const CHUNK = 200
const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'unreal', 'legacy'] as const

/**
 * Admin: miner merge recipes from RollerCoin's forge crafting-list responses, with a preview first.
 * Only recipes that are new or different are saved; a miner's other recipes are kept.
 */
export function RecipesTab() {
  const { miners, loading, refetch } = useMiners()
  const { user } = useAuth()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const byId = useMemo(() => new Map(miners.map(m => [m.id, m])), [miners])
  // RollerCoin miner_id -> which miner and rarity (to name the miners a recipe needs, and as a fallback match)
  const owners = useMemo(() => {
    const map = new Map<string, { id: string; name: string; rarity: string }>()
    for (const m of miners) for (const r of RARITIES) { const id = m[r]?.market_id; if (id) map.set(id, { id: m.id, name: m.name, rarity: r }) }
    return map
  }, [miners])

  const parsed = useMemo(() => {
    if (!text.trim()) return null
    try { return { ok: parseRecipes(text) } } catch (e: any) { return { err: e.message as string } }
  }, [text])

  const plan = useMemo(() => {
    if (!parsed || !('ok' in parsed) || !parsed.ok) return null
    const added: PreviewItem[] = [], changed: PreviewItem[] = []
    const byMiner = new Map<string, { name: string; recipes: Record<string, MergeRecipe> }>()
    const missing = new Set<string>()
    let unchanged = 0
    const needs = (rc: MergeRecipe) => [
      ...rc.miners.map(x => { const o = owners.get(x.id); return (
        <span key={x.id} className="inline-flex items-center gap-1 mr-2">{x.count}× {o ? <><RarityIcon rarity={o.rarity} size={11} />{o.name}</> : `miner …${x.id.slice(-6)}`}</span>
      ) }),
      ...rc.parts.map(x => { const p = PART_IDS[x.id]; return <span key={x.id} className="mr-2">{x.count}× {p ? `${RARITY_LABELS[p.rarity]} ${PART_LABELS[p.part]}` : `part …${x.id.slice(-6)}`}</span> }),
      rc.other ? <span key="o">+ {rc.other}</span> : null,
    ]
    const price = (rc: MergeRecipe) => (rc.price > 0 && rc.currency ? `${rc.price.toLocaleString()} ${rc.currency}` : 'no price')
    for (const p of parsed.ok.recipes as ParsedRecipe[]) {
      // match the miner by filename, else by the crafted miner_id
      const miner = byId.get(p.filename) ?? (owners.get(p.recipe.result_id) ? byId.get(owners.get(p.recipe.result_id)!.id) : undefined)
      if (!miner) { missing.add(p.name); continue }
      const old = miner.recipes?.[p.rarity] as MergeRecipe | undefined
      if (sameRecipe(old, p.recipe)) { unchanged++; continue }
      const entry = byMiner.get(miner.id) ?? { name: miner.name, recipes: { ...(miner.recipes ?? {}) } as Record<string, MergeRecipe> }
      entry.recipes[p.rarity] = p.recipe
      byMiner.set(miner.id, entry)
      const item: PreviewItem = {
        key: `${miner.id}|${p.rarity}`,
        title: `${miner.name}`,
        image: RC.minerImage(miner.id), pixel: true,
        lines: [
          <span className="inline-flex items-center gap-1">→ <RarityIcon rarity={p.rarity} size={12} /> {RARITY_LABEL[p.rarity]} · {price(p.recipe)}</span>,
          <span className="flex flex-wrap">{needs(p.recipe)}</span>,
          ...(old ? [<span className="text-slate-500">was: {price(old)} · {[...old.miners, ...old.parts].map(x => `${x.count}×`).join(' ')}</span>] : []),
        ],
      }
      ;(old ? changed : added).push(item)
    }
    const rows = [...byMiner.entries()].map(([id, e]) => ({ id, name: e.name, recipes: e.recipes }))
    return { rows, added, changed, unchanged, missing: [...missing], total: parsed.ok.recipes.length, skipped: parsed.ok.skipped }
  }, [parsed, byId, owners])

  const runImport = async () => {
    if (!plan || plan.rows.length === 0) return
    setBusy(true); setError(null); setDone(null)
    try {
      const now = new Date().toISOString()
      // id + name (required on an upsert) + recipes: only the recipes column changes on these miners
      for (let i = 0; i < plan.rows.length; i += CHUNK) {
        setProgress(`${Math.min(i + CHUNK, plan.rows.length)} / ${plan.rows.length} miners`)
        await adminMutate('upsert', 'miners', plan.rows.slice(i, i + CHUNK).map(r => ({ ...r, updated_at: now })), { onConflict: 'id' })
      }
      adminMutate('insert', 'change_history', {
        table_name: 'miners', action: 'import', record_id: 'rc-recipes', record_name: `${plan.added.length + plan.changed.length} merge recipes`,
        changes: { added: plan.added.length, updated: plan.changed.length, miners: plan.rows.length }, changed_by: user?.email,
      }).catch(err => console.error('Error logging import to change_history:', err))
      pushTableToSheets('merges').catch(err => console.error('[SHEETS] Background push failed for merges:', err))
      setDone(`Saved ${plan.added.length} new and ${plan.changed.length} updated recipes (${plan.rows.length} miners).`)
      setText('')
      refetch()
    } catch (e: any) {
      setError(e.message ?? 'Import failed')
    } finally {
      setBusy(false); setProgress('')
    }
  }

  const recipeCount = miners.reduce((n, m) => n + Object.keys(m.recipes ?? {}).length, 0)

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex items-center gap-2 mb-1">
          <Upload className="h-5 w-5 text-purple-400" />
          <h3 className="font-display font-semibold text-white">Import merge recipes from RollerCoin</h3>
          <span className="ml-auto text-xs text-slate-500">{loading ? '' : `${recipeCount.toLocaleString()} recipes saved`}</span>
        </div>
        <div className="text-xs text-slate-400 mb-3 flex items-start gap-1.5">
          <Info className="h-3.5 w-3.5 mt-0.5 shrink-0 text-purple-400" />
          <p><b>Forge → Merge → Miners</b>: <code>crafting-list</code></p>
        </div>
        <RcFetchButton className="mb-2" label="Fetch newest recipes" paths={[0, 12, 24, 36, 48, 60].map(skip => `/api/forge/crafting-list?sort=created&sort_direction=-1&group_code=miners_merge&is_craftable=false&skip=${skip}&limit=12&group=merge`)}
          onLoaded={texts => { setText(texts.join('\n')); setDone(null); setError(null) }} />
        <textarea
          value={text} onChange={e => { setText(e.target.value); setDone(null); setError(null) }}
          placeholder='{"success":true,"data":{"craftings":[…]}}' spellCheck={false}
          className="w-full h-28 bg-tint-0f0b17 border border-slate-700 rounded-xl text-xs font-mono text-slate-200 p-3 focus:outline-none focus:border-purple-500 resize-y placeholder:text-slate-600"
        />
        <div className="mt-3 flex items-center gap-3 flex-wrap">
          <Button onClick={runImport} loading={busy} disabled={!plan || plan.rows.length === 0 || loading}>
            {plan && plan.rows.length ? `Add ${plan.added.length} new${plan.changed.length ? ` · update ${plan.changed.length}` : ''}` : 'Import recipes'}
          </Button>
          {loading && <Spinner size="sm" label="Loading miners…" />}
          {busy && progress && <span className="text-xs text-slate-400">Saving {progress}…</span>}
          {plan && !busy && <span className="text-xs text-slate-400">{plan.total.toLocaleString()} recipes in this paste{plan.skipped ? ` · ${plan.skipped} skipped` : ''}</span>}
          {plan && plan.missing.length > 0 && (
            <span className="text-xs text-amber-300 flex items-center gap-1" title={plan.missing.join(', ')}>
              <AlertTriangle className="h-3.5 w-3.5" />{plan.missing.length} miner{plan.missing.length === 1 ? '' : 's'} not in the database yet: {plan.missing.slice(0, 5).join(', ')}{plan.missing.length > 5 ? '…' : ''}
            </span>
          )}
          {parsed && 'err' in parsed && <span className="text-xs text-amber-300 flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" />{parsed.err}</span>}
          {done && <span className="text-xs text-green-400 flex items-center gap-1"><CheckCircle className="h-3.5 w-3.5" />{done}</span>}
          {error && <span className="text-xs text-red-400 flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" />{error}</span>}
        </div>
        {plan && <ImportPreview added={plan.added} changed={plan.changed} unchanged={plan.unchanged} noun="recipes" />}
      </Card>
    </div>
  )
}

/**
 * New merge recipes from RollerCoin's Forge (crafting-list, newest first, the same for every player): the collector's
 * evening run (11 PM UTC+8, after new miners) and the admin's Run now. Reads pages until one has nothing new, and saves
 * them like the admin's recipe import (a miner's recipes per rarity), then the merges spreadsheet.
 * The reading is the admin page's own (_eventParsers.js bundles src/lib/rcRecipes.ts).
 */
import { createServiceSupabase } from './_supabase.js'
import { rcGetAuthed } from './_collector.js'
import { parseRecipes, sameRecipe } from './_eventParsers.js'

const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'unreal', 'legacy'] as const
const PAGE = 12, MIN_PAGES = 2, MAX_PAGES = 15, FULL_PAGES = 400

export interface RecipeRun { ok: boolean; added: number; changed: number; miners: string[]; missing: string[]; pages: number; reason?: string }

/**
 * full: every page (the admin's "Check all"); otherwise the newest until a page has nothing new, reading at least
 * enough pages for newMerges (the merge rarities just added: one recipe each, 12 to a page; some miners have none).
 */
export async function collectRecipes({ full = false, newMerges = 0 } = {}): Promise<RecipeRun> {
  const minPages = Math.max(MIN_PAGES, Math.ceil(newMerges / PAGE) + 1)
  const maxPages = full ? FULL_PAGES : Math.max(MAX_PAGES, minPages + 3)
  const sb = createServiceSupabase()
  const saved: any[] = []
  for (let page = 0; ; page++) {
    const { data, error } = await sb.from('miners').select('id, name, recipes, ' + RARITIES.map(r => `${r}_market_id`).join(', '))
      .is('deleted_at', null).range(page * 1000, page * 1000 + 999)
    if (error) return { ok: false, added: 0, changed: 0, miners: [], missing: [], pages: 0, reason: error.message }
    saved.push(...(data ?? []))
    if (!data || data.length < 1000) break
  }
  const byId = new Map(saved.map(m => [m.id, m]))
  const byMarket = new Map<string, any>()
  for (const m of saved) for (const r of RARITIES) if (m[`${r}_market_id`]) byMarket.set(String(m[`${r}_market_id`]), m)

  const rows = new Map<string, { id: string; name: string; recipes: Record<string, unknown> }>()
  const missing = new Set<string>()
  let added = 0, changed = 0, pages = 0
  for (let p = 0; p < maxPages; p++) {
    const r = await rcGetAuthed(`/api/forge/crafting-list?sort=created&sort_direction=-1&group_code=miners_merge&is_craftable=false&skip=${p * PAGE}&limit=${PAGE}&group=merge`)
    if (!r.ok) return { ok: false, added, changed, miners: [], missing: [...missing], pages, reason: r.error }
    pages++
    let parsed
    try { parsed = parseRecipes(r.text) } catch { break }   // past the last page: no recipes in it
    let anyNew = false
    for (const rec of parsed.recipes) {
      const miner = byId.get(rec.filename) ?? byMarket.get(String(rec.recipe?.result_id ?? ''))
      if (!miner) { missing.add(rec.name); continue }
      const entry = rows.get(miner.id) ?? { id: miner.id, name: miner.name, recipes: { ...(miner.recipes ?? {}) } }
      const old = entry.recipes[rec.rarity]
      if (sameRecipe(old, rec.recipe)) continue
      anyNew = true
      if (old) changed++; else added++
      entry.recipes[rec.rarity] = rec.recipe
      rows.set(miner.id, entry)
    }
    if (parsed.recipes.length < PAGE || (!full && !anyNew && p + 1 >= minPages)) break
    await new Promise(res => setTimeout(res, 250))
  }

  const list = [...rows.values()]
  const now = new Date().toISOString()
  for (let i = 0; i < list.length; i += 100) {
    const { error } = await sb.from('miners').upsert(list.slice(i, i + 100).map(r => ({ ...r, updated_at: now })), { onConflict: 'id' })
    if (error) return { ok: false, added, changed, miners: [], missing: [...missing], pages, reason: error.message }
  }
  if (list.length) {
    await sb.from('change_history').insert({
      table_name: 'miners', action: 'import', record_id: 'rc-recipes', record_name: `${added + changed} merge recipes (collector)`,
      changes: { recipes: true, added, updated: changed, miners: list.map(r => r.name) }, changed_by: 'collector',
    })
    try {
      const { pushMergesToSheets } = await import('../sheets/push.js')
      await pushMergesToSheets(sb)
    } catch (e) { console.error('collector: merges Sheets push failed', e instanceof Error ? e.message : e) }
  }
  return { ok: true, added, changed, miners: list.map(r => r.name), missing: [...missing], pages }
}

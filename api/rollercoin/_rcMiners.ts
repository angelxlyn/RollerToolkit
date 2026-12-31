/**
 * New miners from RollerCoin's Storage → Collection (the collector's evening run, 11 PM UTC+8, and the admin's Fetch
 * button). Reads the newest pages of Basic and Merge until a page has nothing new, so a big release is caught whole.
 * New miners are added at the top (like the admin's import); a known miner only gets rarities it didn't have yet.
 * RollerCoin lists the collector account's own miners first, then the rest newest first, so the newest miners start
 * after the ones it owns: the admin types those counts (Basic and Merge, as the Collection tabs show them).
 * Changes to known miners (set, sellable, power) stay with the admin's import and its preview.
 * The reading is the same as src/lib/rcCollection.ts parseCollectionResponses (keep the two alike).
 */
import { createServiceSupabase } from './_supabase.js'
import { rcGetAuthed } from './_collector.js'

const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'unreal', 'legacy'] as const
type Rarity = typeof RARITIES[number]
const PAGE = 24, MAX_PAGES = 10, MIN_PAGES = 2, FULL_PAGES = 120

/** RollerCoin's type / level → our rarity column (same as rcCollection rarityFor) */
function rarityFor(type: string, level: number): Rarity | null {
  if (type === 'old_merge') return 'legacy'
  if (type === 'basic') return level === 0 ? 'common' : null
  if (type === 'merge') return level >= 1 && level <= 5 ? RARITIES[level] : null
  return null
}

interface Found {
  id: string; name: string; cell: number; description: string; sellable: boolean; set_name: string | null
  in_set: Rarity[]; not_in_set: Rarity[]
  rarities: Partial<Record<Rarity, { power: number; bonus: number; market_id: string }>>
}

/** items RollerCoin listed that couldn't be read (named in the result, to look into) */
function readItems(items: any[], into: Map<string, Found>, skipped: string[] = []) {
  const en = (t: any) => String(t?.en ?? t ?? '').trim()
  for (const raw of items) {
    const name = en(raw?.name)
    const filename = String(raw?.filename ?? '').trim()
    const power = Number(raw?.power)
    const bonus = Number(raw?.bonus_power ?? raw?.bonus_percent)
    const rarity = rarityFor(String(raw?.type ?? ''), Number(raw?.level))
    if (!name || !filename || filename.length > 120 || /\s/.test(filename) || !Number.isFinite(power) || !rarity) {
      skipped.push(`${name || '(no name)'} [${String(raw?.type ?? '?')} ${raw?.level ?? '?'}${filename ? `, ${filename}` : ''}]`)
      continue
    }
    const m = into.get(filename) ?? {
      id: filename, name, cell: Number(raw?.width) === 1 ? 1 : 2, description: en(raw?.description),
      sellable: false, set_name: null, in_set: [], not_in_set: [], rarities: {},
    }
    m.rarities[rarity] = { power, bonus: (Number.isFinite(bonus) ? bonus : 0) / 100, market_id: String(raw?.miner_id ?? '').trim() }
    if (raw?.is_can_be_sold_on_mp) m.sellable = true
    if (!m.description) m.description = en(raw?.description)
    const setTitle = en(raw?.set_title)
    if (raw?.is_in_set && setTitle) { m.set_name = setTitle; m.in_set.push(rarity) } else m.not_in_set.push(rarity)
    into.set(filename, m)
  }
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

export interface MinerRun {
  ok: boolean; added: string[]; filled: string[]; pages: number; skipped?: string[]; reason?: string
  /** Check all: recent miners with a merge recipe for a rarity RollerCoin's Collection still didn't list */
  waiting?: string[]
  newMerges?: number   // new merge rarities (Uncommon to Unreal) saved: each has a recipe, for the recipe run's page count
}
const MERGE_RARITIES = ['uncommon', 'rare', 'epic', 'legendary', 'unreal']

/**
 * full: every page of Basic (about 80) instead of stopping at the first page with nothing new, to catch miners that
 * were missed at any point; Merge still stops early (its list is several times longer). The admin's "Check all".
 */
export async function collectNewMiners({ full = false } = {}): Promise<MinerRun> {
  const sb = createServiceSupabase()
  // what's saved: by id, and by any of RollerCoin's miner_ids (a saved id can be spelled differently)
  const saved: any[] = []
  for (let page = 0; ; page++) {
    const { data, error } = await sb.from('miners').select('id, ' + RARITIES.map(r => `${r}_power, ${r}_market_id`).join(', '))
      .range(page * 1000, page * 1000 + 999)
    if (error) return { ok: false, added: [], filled: [], pages: 0, reason: error.message }
    saved.push(...(data ?? []))
    if (!data || data.length < 1000) break
  }
  const byId = new Map(saved.map(m => [m.id, m]))
  const byMarket = new Map<string, any>()
  for (const m of saved) for (const r of RARITIES) if (m[`${r}_market_id`]) byMarket.set(String(m[`${r}_market_id`]), m)
  const known = (f: Found) => byId.get(f.id) ?? Object.values(f.rarities).map(v => v?.market_id && byMarket.get(v.market_id)).find(Boolean)

  // miners added in the last 30 days with a merge recipe for a rarity they have no power for (RollerCoin listed the
  // rarity late): Check all reads the whole merge list until it has them all
  const { data: recent } = await sb.from('miners').select('id, name, recipes, ' + MERGE_RARITIES.map(r => `${r}_power`).join(', '))
    .gte('created_at', new Date(Date.now() - 30 * 86400 * 1000).toISOString()).is('deleted_at', null)
  const wanted = new Map<string, Set<string>>()   // miner id -> rarities still missing
  for (const m of (recent ?? []) as any[]) {
    const miss = MERGE_RARITIES.filter(r => m.recipes?.[r] && m[`${r}_power`] == null)
    if (miss.length) wanted.set(m.id, new Set(miss))
  }
  const wantedNames = new Map(((recent ?? []) as any[]).map(m => [m.id, m.name]))
  const stillWanted = () => [...wanted.values()].some(s => s.size)

  // newest first, page by page, until a page has nothing new (per type)
  const found = new Map<string, Found>()
  const skipped: string[] = []
  let pages = 0
  // the collector account's own miners come first: start a page before where the rest begin (in case it got a few more)
  const { data: owned } = await sb.from('rc_collector').select('owned_basic, owned_merge').eq('id', 1).maybeSingle()
  for (const type of ['basic', 'merge'] as const) {
    // Check all: every page of Basic; of Merge, until the waiting rarities are found (with a time limit)
    const all = full && (type === 'basic' || stillWanted())
    const started = Date.now()
    const ownedCount = Number((owned as any)?.[`owned_${type}`]) || 0
    const first = all ? 0 : Math.max(0, Math.floor(ownedCount / PAGE) - 1)
    for (let p = first; p < first + (all ? FULL_PAGES : MAX_PAGES); p++) {
      const r = await rcGetAuthed(`/api/storage/collection/items?type=${type}&sort=date&sort_direction=-1&skip=${p * PAGE}&limit=${PAGE}`)
      if (!r.ok) return { ok: false, added: [], filled: [], pages, reason: r.error }
      pages++
      const items: any[] = r.json?.data?.items ?? []
      const page = new Map<string, Found>()
      readItems(items, page, skipped)
      let anyNew = false
      for (const f of page.values()) {
        const old = known(f)
        if (old) for (const r of Object.keys(f.rarities)) wanted.get(old.id)?.delete(r)
        if (!old || Object.keys(f.rarities).some(k => old[`${k}_power`] == null)) anyNew = true
        const prev = found.get(f.id)
        if (prev) { Object.assign(prev.rarities, f.rarities); prev.in_set.push(...f.in_set); prev.not_in_set.push(...f.not_in_set) } else found.set(f.id, f)
      }
      // RollerCoin's "newest" can be out of order by a few: always look at the first pages
      if (items.length < PAGE || (!all && !anyNew && p + 1 - first >= MIN_PAGES + 1)) break
      if (all && type === 'merge' && (!stillWanted() || Date.now() - started > 45_000)) break
      await new Promise(res => setTimeout(res, all ? 200 : 300))
    }
  }

  // sets by name, for new miners in a set
  const { data: sets } = await sb.from('sets').select('id, name')
  const setId = new Map((sets ?? []).map((s: any) => [norm(s.name), s.id]))
  const now = new Date().toISOString()
  const inserts: Record<string, unknown>[] = []
  const filled: string[] = []
  let newMerges = 0
  // newest first, as RollerCoin lists them
  for (const f of found.values()) {
    const old = known(f)
    if (!old) {
      const set_id = f.set_name ? setId.get(norm(f.set_name)) ?? null : null
      const inSet = RARITIES.filter(r => f.in_set.includes(r))
      const row: Record<string, unknown> = {
        id: f.id, name: f.name, cell: f.cell, description: f.description, tags: [], sellable: f.sellable,
        set_id, set_rarities: set_id && f.not_in_set.length ? inSet : null, updated_at: now,
      }
      for (const r of RARITIES) {
        const v = f.rarities[r]
        row[`${r}_power`] = v?.power ?? null; row[`${r}_bonus`] = v?.bonus ?? null; row[`${r}_market_id`] = v?.market_id || null
      }
      inserts.push(row)
      newMerges += MERGE_RARITIES.filter(r => f.rarities[r as Rarity]).length
      continue
    }
    // a known miner: only the rarities it doesn't have yet
    const values: Record<string, unknown> = {}
    for (const r of RARITIES) {
      const v = f.rarities[r]
      if (v && old[`${r}_power`] == null) {
        values[`${r}_power`] = v.power; values[`${r}_bonus`] = v.bonus; values[`${r}_market_id`] = v.market_id || null
        if (MERGE_RARITIES.includes(r)) newMerges++
      }
    }
    if (Object.keys(values).length) {
      const { error } = await sb.from('miners').update({ ...values, updated_at: now }).eq('id', old.id)
      if (!error) filled.push(f.name)
    }
  }
  if (inserts.length) {
    // new miners at the top (lower sort_order = newer), newest first
    const { data: top } = await sb.from('miners').select('sort_order').not('sort_order', 'is', null).order('sort_order', { ascending: true }).limit(1)
    const min = Number(top?.[0]?.sort_order ?? 0)
    const n = inserts.length
    const { error } = await sb.from('miners').insert(inserts.map((row, i) => ({ ...row, sort_order: min - (n - i) })))
    if (error) return { ok: false, added: [], filled, pages, reason: error.message }
  }
  if (inserts.length || filled.length) {
    await sb.from('change_history').insert({
      table_name: 'miners', action: 'import', record_id: 'rc-collection', record_name: `${inserts.length + filled.length} miners (collector)`,
      changes: { added: inserts.map(r => r.name), updated: filled }, changed_by: 'collector',
    })
    try {
      const { pushMinersToSheets } = await import('../sheets/push.js')
      await pushMinersToSheets(sb)
    } catch (e) { console.error('collector: miners Sheets push failed', e instanceof Error ? e.message : e) }
  }
  const waiting = full ? [...wanted].filter(([, s]) => s.size).map(([id, s]) => `${wantedNames.get(id) ?? id} (${[...s].join(', ')})`) : undefined
  return { ok: true, added: inserts.map(r => String(r.name)), filled, pages, skipped: [...new Set(skipped)], newMerges, waiting }
}

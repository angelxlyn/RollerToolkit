import { supabase } from './supabase'
import { adminMutate } from './adminApi'
import { LOCAL_ADMIN, localRows, localUpsert, localDelete } from './localAdmin'
import { nonZeroExtras, regroupBuilder, byRcOrder, shownHamster, shownSet, type Expedition, type Hamster, type HamsterDb, type MyHamster, type PetSet } from './rcHamsters'

/**
 * Shared hamster catalog: one row per hamster, set, and expedition.
 * A player's own hamsters always stay in their browser.
 */
const HAMSTERS_TABLE = 'hamsters'
const SETS_TABLE = 'hamster_sets'
const EXPEDITIONS_TABLE = 'hamster_expeditions'
const LEGACY_TABLE = 'hamster_db'
export const HAMSTER_DB_EVENT = 'rt-hamster-db'
/** tells the site's other open tabs that the hamster data changed (an admin save in another tab) */
export const hamsterDbChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('rt-hamster-db') : null

// every bonus is read and saved as RollerCoin shows it (signed: see shownValue), whatever an older row holds
function hamsterFromRow(row: Record<string, any>): Hamster {
  return shownHamster(hamsterFromRowRaw(row))
}
function hamsterFromRowRaw(row: Record<string, any>): Hamster {
  const generation = row.generation == null ? null : Number(row.generation)
  return {
    id: String(row.id),
    name: String(row.name ?? row.id),
    slug: row.slug ?? null,
    image: row.image ?? null,
    setId: row.set_id ?? null,
    gen: generation === 1 || generation === 2 || generation === 3 ? generation : null,
    genManual: row.generation_manual ?? false,
    base: row.base_stats ?? null,
    baseLevel: Number(row.base_level) || 1,
    baseManual: row.base_manual ?? false,
    extras: nonZeroExtras(row.extra_characteristics ?? {}),
    lootItems: row.loot_items ?? [],
    ultimates: row.ultimate_abilities ?? [],
    builder: regroupBuilder(row.passive_ability_groups ?? []),
    detailed: row.detailed ?? false,
    background: row.background ?? null,
    skins: row.skins ?? [],
    blog: row.blog ?? null,
    released: row.released_on ?? null,
    order: row.sort_order ?? null,
  }
}

function hamsterToRow(raw: Hamster, updatedAt: string) {
  const hamster = shownHamster(raw)
  return {
    id: hamster.id,
    name: hamster.name,
    slug: hamster.slug,
    image: hamster.image,
    set_id: hamster.setId,
    generation: hamster.gen,
    generation_manual: hamster.genManual ?? false,
    base_stats: hamster.base,
    base_level: hamster.baseLevel,
    base_manual: hamster.baseManual ?? false,
    extra_characteristics: nonZeroExtras(hamster.extras),
    loot_items: hamster.lootItems,
    ultimate_abilities: hamster.ultimates,
    passive_ability_groups: hamster.builder,
    detailed: hamster.detailed ?? false,
    background: hamster.background,
    skins: hamster.skins,
    blog: hamster.blog ?? null,
    released_on: hamster.released ?? null,
    // only sent once an order is set, so saving works before the sort_order migration has been run
    ...(hamster.order != null ? { sort_order: hamster.order } : {}),
    updated_at: updatedAt,
  }
}

function setFromRow(row: Record<string, any>): PetSet {
  return shownSet({ id: String(row.id), name: row.name ?? 'Set', image: row.image ?? null, levels: row.levels ?? [], members: row.members ?? [] })
}

function expeditionFromRow(row: Record<string, any>): Expedition {
  return {
    id: String(row.id),
    name: row.name ?? 'Expedition',
    seconds: Number(row.seconds) || 0,
    difficulty: Number(row.difficulty) || 5,
    lootChance: Number(row.loot_chance) || 0,
    lootValue: Number(row.loot_value) || 0,
    image: row.image ?? null,
    tag: row.tag ?? null,
    sort: row.sort == null || row.sort === '' ? null : Number(row.sort),
  }
}

function setToRow(set: PetSet, updatedAt: string) {
  return { ...shownSet(set), updated_at: updatedAt }
}

function expeditionToRow(expedition: Expedition, updatedAt: string) {
  return {
    id: expedition.id,
    name: expedition.name,
    seconds: expedition.seconds,
    difficulty: expedition.difficulty,
    loot_chance: expedition.lootChance,
    loot_value: expedition.lootValue,
    image: expedition.image,
    tag: expedition.tag,
    sort: expedition.sort ?? null,
    updated_at: updatedAt,
  }
}

/**
 * Saves (adds or updates) these rows. Only the rows named in `remove` are deleted: a row is never deleted just
 * because it's missing from what's being saved, so a list that hadn't finished loading can't wipe the table.
 */
async function saveRows(table: string, rows: Record<string, any>[], remove: string[] = []) {
  if (LOCAL_ADMIN) {
    for (const row of rows) localUpsert(table, row, 'id')
    for (const id of remove) localDelete(table, 'id', id)
    return
  }
  if (rows.length > 0) await adminMutate('upsert', table, rows, { onConflict: 'id' })
  await Promise.all(remove.map(id => adminMutate('delete', table, undefined, { id })))
}

export async function loadHamsterDb(): Promise<HamsterDb> {
  if (LOCAL_ADMIN) {
    const legacy = localRows<any>(LEGACY_TABLE).find(row => row.id === 'main')?.data as (Partial<HamsterDb> & { species?: Record<string, Hamster> }) | undefined
    const hamsters = Object.fromEntries([
      ...Object.entries(legacy?.hamsters ?? legacy?.species ?? {}).map(([id, h]) => [id, shownHamster(h)] as const),
      ...localRows<Record<string, any>>(HAMSTERS_TABLE).map(row => [row.id, hamsterFromRow(row)] as const),
    ])
    const sets = new Map((legacy?.sets ?? []).map(set => [set.id, shownSet(set)]))
    for (const row of localRows<Record<string, any>>(SETS_TABLE)) sets.set(row.id, setFromRow(row))
    const expeditions = new Map((legacy?.expeditions ?? []).map(expedition => [expedition.id, expedition]))
    for (const row of localRows<Record<string, any>>(EXPEDITIONS_TABLE)) expeditions.set(row.id, expeditionFromRow(row))
    return {
      hamsters,
      sets: [...sets.values()],
      expeditions: [...expeditions.values()].sort(byRcOrder),
      updatedAt: legacy?.updatedAt ?? null,
    }
  }

  const [hamstersResult, setsResult, expeditionsResult] = await Promise.all([
    supabase.from(HAMSTERS_TABLE).select('*'),
    supabase.from(SETS_TABLE).select('*'),
    supabase.from(EXPEDITIONS_TABLE).select('*'),
  ])
  if (hamstersResult.error) throw new Error(`Could not load hamsters: ${hamstersResult.error.message}`)
  if (setsResult.error) throw new Error(`Could not load hamster sets: ${setsResult.error.message}`)
  if (expeditionsResult.error) throw new Error(`Could not load hamster expeditions: ${expeditionsResult.error.message}`)

  return {
    hamsters: Object.fromEntries((hamstersResult.data ?? []).map(row => [row.id, hamsterFromRow(row)])),
    sets: (setsResult.data ?? []).map(setFromRow),
    // in RollerCoin's order (the database returns them in any order)
    expeditions: (expeditionsResult.data ?? []).map(expeditionFromRow).sort(byRcOrder),
    updatedAt: [
      ...(hamstersResult.data ?? []).map(row => row.updated_at),
      ...(setsResult.data ?? []).map(row => row.updated_at),
      ...(expeditionsResult.data ?? []).map(row => row.updated_at),
    ].filter(Boolean).sort().pop() ?? null,
  }
}

/** saves the hamster data; `remove` lists what the admin deleted (nothing else is ever deleted) */
export async function saveHamsterDb(db: HamsterDb, remove: { hamsters?: string[]; sets?: string[]; expeditions?: string[] } = {}) {
  const updatedAt = new Date().toISOString()
  await Promise.all([
    saveRows(HAMSTERS_TABLE, Object.values(db.hamsters).map(hamster => hamsterToRow(hamster, updatedAt)), remove.hamsters),
    saveRows(SETS_TABLE, db.sets.map(set => setToRow(set, updatedAt)), remove.sets),
    saveRows(EXPEDITIONS_TABLE, db.expeditions.map(expedition => expeditionToRow(expedition, updatedAt)), remove.expeditions),
  ])
  if (LOCAL_ADMIN) localDelete(LEGACY_TABLE, 'id', 'main')
  window.dispatchEvent(new Event(HAMSTER_DB_EVENT))
  hamsterDbChannel?.postMessage('saved')
}

const LS_MINE = 'rollertoolkit_my_hamsters'
export const readMine = (): MyHamster[] => {
  try {
    type StoredHamster = Omit<MyHamster, 'hamsterId'> & {
      hamsterId?: string
      speciesId?: string
      stats?: unknown
      statsLevel?: unknown
      slug?: string | null
    }
    const stored = JSON.parse(localStorage.getItem(LS_MINE) ?? '[]') as StoredHamster[]
    const hamsters = stored.map(hamster => ({
      uid: hamster.uid,
      hamsterId: hamster.hamsterId ?? hamster.speciesId ?? '',
      name: hamster.name,
      level: hamster.level,
      setBonuses: hamster.setBonuses ?? null,
    }))
    try { localStorage.setItem(LS_MINE, JSON.stringify(hamsters)) } catch { /* ignore */ }
    return hamsters
  } catch { return [] }
}
export const writeMine = (v: MyHamster[]) => {
  try {
    localStorage.setItem(LS_MINE, JSON.stringify(v.map(({ uid, hamsterId, name, level, setBonuses }) => ({ uid, hamsterId, name, level, setBonuses }))))
  } catch { /* ignore */ }
}

// RollerCoin merge recipes (/api/forge/crafting-list?group_code=miners_merge, needs a login, so pasted)
// -> each miner's `recipes`, keyed by the rarity you craft.
//
// Each crafting: result (the miner you get: _id = its miner_id, item_data.level 1..5, filename),
// required_items (type "miners" -> miners, "mutation_components" -> parts, anything else -> other),
// price {currency, amount} in small units (40000000 = 40 RLT).

import { jsonChunks } from './rcRacks'
import type { MergeRecipe } from '../types'

export const MERGE_LEVELS = ['uncommon', 'rare', 'epic', 'legendary', 'unreal'] as const
export type MergeRarity = typeof MERGE_LEVELS[number]

export interface ParsedRecipe {
  filename: string          // the miner (= our miner id)
  name: string
  rarity: MergeRarity       // the rarity this recipe makes
  recipe: MergeRecipe
}

const SMALL = 1e6
const en = (t: any) => String(t?.en ?? t ?? '').trim()

/** One or more crafting-list responses pasted one after another. */
export function parseRecipes(text: string): { recipes: ParsedRecipe[]; entries: number; skipped: number } {
  const chunks = jsonChunks(text)
  if (chunks.length === 0) throw new Error('No JSON found. Paste the forge/crafting-list responses (group_code=miners_merge).')
  const list: any[] = chunks.flatMap((j: any) => j?.data?.craftings ?? j?.craftings ?? (Array.isArray(j) ? j : []))
  if (list.length === 0) throw new Error('No "craftings" found. Paste the forge/crafting-list responses.')
  const out = new Map<string, ParsedRecipe>()   // filename|rarity -> latest
  let skipped = 0
  for (const c of list) {
    const res = c?.result
    const data = res?.item_data ?? {}
    const filename = String(data.filename ?? '').trim()
    const level = Number(data.level)
    const rarity = MERGE_LEVELS[level - 1]
    const resultId = String(res?._id ?? '').trim()
    if (res?.type !== 'miners' || !filename || !rarity || data.is_old_merge || !resultId) { skipped++; continue }
    const req: any[] = Array.isArray(c.required_items) ? c.required_items : []
    const miners = req.filter(r => r.type === 'miners').map(r => ({ id: String(r.item_id), count: Number(r.count) || 0 }))
    const parts = req.filter(r => r.type === 'mutation_components').map(r => ({ id: String(r.item_id), count: Number(r.count) || 0 }))
    const other = req.filter(r => r.type !== 'miners' && r.type !== 'mutation_components')
      .map(r => `${r.count}× ${en(r.name) || r.type}`).join(', ')
    const amount = Number(c.price?.amount)
    const recipe: MergeRecipe = {
      result_id: resultId, miners, parts,
      currency: String(c.price?.currency ?? ''),
      price: Number.isFinite(amount) ? Math.round((amount / SMALL) * 1e6) / 1e6 : 0,
      ...(other ? { other } : {}),
    }
    out.set(`${filename}|${rarity}`, { filename, name: en(res.name) || filename, rarity, recipe })
  }
  return { recipes: [...out.values()], entries: list.length, skipped }
}

/** same recipe? (ignores order of the items) */
export function sameRecipe(a: MergeRecipe | undefined, b: MergeRecipe): boolean {
  if (!a) return false
  const key = (r: MergeRecipe) => JSON.stringify([
    r.result_id, r.currency, Number(r.price),
    [...(r.miners ?? [])].map(x => `${x.id}:${x.count}`).sort(),
    [...(r.parts ?? [])].map(x => `${x.id}:${x.count}`).sort(),
    r.other ?? '',
  ])
  return key(a) === key(b)
}

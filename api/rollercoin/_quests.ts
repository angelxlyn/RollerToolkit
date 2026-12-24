/**
 * The daily bonus quest from RollerCoin's quests/tasks?type=daily answer, for the server (the collector's daily run).
 * The same reading as src/lib/rcQuests.ts parseBonusQuest (keep the two alike): the task with task_group "bonus",
 * the same for every player, until end_date (00:00 UTC).
 */
export interface QuestReward { type: string; amount: number; currency: string; item_id?: string | null }
export interface BonusQuest {
  type: string; title: string; count: number; game_name: string | null; unlock_after: number | null; rewards: QuestReward[]
}

const fill = (tpl: string, vars: Record<string, string | number>) =>
  tpl.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)).replace(/^\{(?=[A-Z])/, '')
const SMALL_BY_NAME: Record<string, number> = { RLT: 1e6, RST: 1e6, HMT: 1e6, TWT: 1e6 }
const coinAmount = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 6 })

export function parseBonusQuest(text: string): { endDate: string; bonus: BonusQuest } {
  let json: any
  try { json = JSON.parse(text) } catch { throw new Error('RollerCoin\'s quests answer is not valid JSON.') }
  const data = json?.data ?? json
  const tasks: any[] = Array.isArray(data?.tasks) ? data.tasks : []
  if (!tasks.length) throw new Error('No daily quests in RollerCoin\'s answer.')
  const t = tasks.find(x => x?.task_group === 'bonus')
  if (!t) throw new Error('No bonus quest (task_group "bonus") today.')
  if (!data.end_date) throw new Error('RollerCoin\'s answer has no end_date.')
  const count = Number(t.count_repeats) || 0
  const gameName = t.additional_data?.game_name ?? null
  const tpl = String(t.title?.en ?? '')
  const coin = tpl.match(/\{count_repeats\}\s+([A-Z]{2,6})\b/)?.[1]
  const shown = coin && SMALL_BY_NAME[coin] ? coinAmount(count / SMALL_BY_NAME[coin]) : count.toLocaleString('en-US')
  return {
    endDate: String(data.end_date),
    bonus: {
      type: String(t.type ?? ''),
      title: fill(tpl, { count_repeats: shown, game_name: gameName ?? '' }),
      count,
      game_name: gameName,
      unlock_after: Number(t.blocked_tasks?.[0]?.count_repeats) || null,
      rewards: (Array.isArray(t.rewards) ? t.rewards : []).map((r: any) => ({
        type: String(r.type ?? ''), amount: Number(r.amount) || 0, currency: String(r.currency ?? ''), item_id: r.item_id ? String(r.item_id) : null,
      })),
    },
  }
}

// RollerCoin daily quests (/api/quests/tasks?type=daily, needs a login, so an admin pastes it).
// The hidden bonus quest is the task with task_group "bonus"; it unlocks in the game after
// finishing `blocked_tasks[0].count_repeats` other quests, but it's already in the response.
// It's the same for every player and resets at end_date (00:00 UTC).

export interface QuestReward { type: string; amount: number; currency: string; item_id?: string | null }
export interface BonusQuest {
  type: string
  title: string          // filled in: "Win 40 Games", "Win 15 Games in 2048 Coins"
  count: number
  game_name: string | null
  unlock_after: number | null   // quests to finish before it shows in the game
  rewards: QuestReward[]        // raw RollerCoin amounts (small units)
}

const fill = (tpl: string, vars: Record<string, string | number>) =>
  tpl.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)).replace(/^\{(?=[A-Z])/, '')

/** Reads the daily quests response; returns the bonus quest and when it resets. */
export function parseBonusQuest(text: string): { endDate: string; bonus: BonusQuest } {
  let json: any
  try { json = JSON.parse(text) } catch { throw new Error('This is not valid JSON. Paste the whole quests/tasks?type=daily response.') }
  const data = json?.data ?? json
  const tasks: any[] = Array.isArray(data?.tasks) ? data.tasks : []
  if (!tasks.length) throw new Error('No tasks found. Paste the quests/tasks?type=daily response.')
  const t = tasks.find(x => x?.task_group === 'bonus')
  if (!t) throw new Error('No bonus quest (task_group "bonus") in this response.')
  if (!data.end_date) throw new Error('The response has no end_date.')
  const count = Number(t.count_repeats) || 0
  const gameName = t.additional_data?.game_name ?? null
  const tpl = String(t.title?.en ?? '')
  // "Exchange {count_repeats} RLT or more", "Earn {count_repeats} RLT on Task Wall": a coin amount,
  // and RollerCoin gives it in small units (1 RLT = 1,000,000)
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

// small units per coin (RollerCoin's to_small x divider) and display names
const SMALL: Record<string, number> = { RLT: 1e6, RST: 1e6, HMT: 1e6, TWCOIN: 1e6, SAT: 1e10 }
const NAME: Record<string, string> = { TWCOIN: 'TWT', SAT: 'BTC' }
// the same dividers, by the name a quest title uses
const SMALL_BY_NAME: Record<string, number> = { RLT: 1e6, RST: 1e6, HMT: 1e6, TWT: 1e6 }
const coinAmount = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 6 })

/** The bonus quest's title. Quests saved before coin amounts were converted read e.g.
 *  "Exchange 1,000,000 RLT or more"; this shows them as "Exchange 1 RLT or more". */
export function questTitle(b: BonusQuest): string {
  return b.title.replace(/([\d,]+)\s+([A-Z]{2,6})\b/, (m, n: string, coin: string) => {
    const div = SMALL_BY_NAME[coin]
    const v = Number(n.replace(/,/g, ''))
    return div && b.count >= div / 100 && v === b.count ? `${coinAmount(v / div)} ${coin}` : m
  })
}

/** a reward split into its amount ("0.5") and what it is ("RLT"), for showing next to an icon */
export function rewardParts(r: QuestReward): { amount: string; name: string } {
  if (r.type === 'season_xp') return { amount: r.amount.toLocaleString('en-US'), name: 'Season XP' }
  if (r.type === 'money') return { amount: coinAmount(r.amount / (SMALL[r.currency] ?? 1e6)), name: NAME[r.currency] ?? r.currency }
  return { amount: r.amount.toLocaleString('en-US'), name: r.type.replace(/_/g, ' ') }
}

/** "30 Season XP", "0.5 RLT" */
export function rewardText(r: QuestReward): string {
  if (r.type === 'season_xp') return `${r.amount.toLocaleString('en-US')} Season XP`
  if (r.type === 'money') {
    const v = r.amount / (SMALL[r.currency] ?? 1e6)
    return `${v.toLocaleString('en-US', { maximumFractionDigits: 6 })} ${NAME[r.currency] ?? r.currency}`
  }
  return `${r.amount.toLocaleString('en-US')} ${r.type.replace(/_/g, ' ')}`
}

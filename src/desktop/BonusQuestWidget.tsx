import { useEffect, useState } from 'react'
import { Sparkles, X, Lock } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { rewardText, type BonusQuest } from '../lib/rcQuests'

const LS_HIDDEN = 'roller_toolkit_bonus_quest_hidden' // end_date the player closed

const left = (ms: number) => {
  const m = Math.max(0, Math.floor(ms / 60000))
  const h = Math.floor(m / 60)
  return h ? `${h}h ${m % 60}m` : `${m}m`
}

/** Desktop widget: today's hidden bonus quest (same for every player), until the daily reset. */
export function BonusQuestWidget() {
  const [quest, setQuest] = useState<{ end_date: string; bonus: BonusQuest } | null>(null)
  const [now, setNow] = useState(Date.now())
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(LS_HIDDEN) } catch { return null } })

  useEffect(() => {
    let alive = true
    supabase.from('daily_bonus_quests').select('end_date, bonus')
      .gt('end_date', new Date().toISOString()).order('end_date', { ascending: true }).limit(1).maybeSingle()
      .then(({ data }) => { if (alive) setQuest((data as any) ?? null) }, () => {})
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => { alive = false; clearInterval(t) }
  }, [])

  if (!quest) return null
  const ends = new Date(quest.end_date).getTime()
  if (ends <= now || hidden === quest.end_date) return null
  const close = () => { setHidden(quest.end_date); try { localStorage.setItem(LS_HIDDEN, quest.end_date) } catch { /* ignore */ } }

  return (
    <div
      data-desktop-widget
      className="absolute top-4 right-4 z-10 w-64 rounded-2xl border border-fuchsia-400/40 bg-[#1b1033]/85 backdrop-blur-md p-3 shadow-[0_8px_30px_rgba(0,0,0,0.45)] select-text"
    >
      <div className="flex items-center gap-2 mb-1.5">
        <Sparkles className="h-4 w-4 text-fuchsia-300" />
        <p className="text-xs font-semibold uppercase tracking-wider text-fuchsia-200">Bonus quest</p>
        <button type="button" onClick={close} title="Hide until tomorrow" className="ml-auto p-0.5 rounded text-slate-400 hover:text-white">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <p className="text-sm font-semibold text-white leading-snug">{quest.bonus.title}</p>
      <div className="mt-1.5 flex flex-wrap gap-1">
        {quest.bonus.rewards.map((r, i) => (
          <span key={i} className="text-[11px] px-1.5 py-0.5 rounded-md bg-white/10 text-slate-100">{rewardText(r)}</span>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
        {quest.bonus.unlock_after
          ? <span className="flex items-center gap-1"><Lock className="h-3 w-3" />After {quest.bonus.unlock_after} daily quests</span>
          : <span />}
        <span>Resets in {left(ends - now)}</span>
      </div>
    </div>
  )
}

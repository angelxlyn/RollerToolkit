import { useCallback, useEffect, useState } from 'react'
import { Carousel } from '../components/Carousel'
import { Bot, CheckCircle, AlertTriangle, RefreshCw, Sparkles, Zap, Radio, Play, CalendarDays, Merge } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { adminMutate } from '../lib/adminApi'
import { Card } from '../components/ui/Card'
import { Spinner } from '../components/ui/Spinner'
import { RC } from '../lib/utils'
import { rewardText, questTitle, type BonusQuest } from '../lib/rcQuests'

/**
 * Admin: what the collector updated by itself (the daily quest, new miners, live league stats), to double-check.
 * Its status, a "run now" for each part, and the changes it made, newest first (change_history by 'collector').
 */

interface Status { hasLogin: boolean; status: string; lastOkAt: string | null; lastError: string | null; leagues: number | null; questAt?: string | null; minersAt?: string | null; eventsAt?: string | null; ownedBasic?: number | null; ownedMerge?: number | null; recipesAt?: string | null }
interface Entry { id: string; table_name: string; action: string; record_name: string | null; changes: any; created_at: string }

function ago(iso: string | null | undefined) {
  if (!iso) return 'never'
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  const h = Math.floor(min / 60)
  return h < 48 ? `${h} h ago` : `${Math.floor(h / 24)} days ago`
}
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const fmtReward = (v: number) => (v >= 1 ? v.toLocaleString('en-US', { maximumFractionDigits: 4 }) : v.toPrecision(4))

async function adminGet(url: string) {
  const token = (await supabase.auth.getSession()).data.session?.access_token
  const r = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
  return r.json().catch(() => null)
}

export function AutoUpdatesTab() {
  const [st, setSt] = useState<Status | null>(null)
  const [quest, setQuest] = useState<{ end_date: string; bonus: BonusQuest } | null>(null)
  const [feed, setFeed] = useState<Entry[] | null>(null)
  const [running, setRunning] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  // the collector account's own Basic / Merge counts (RollerCoin lists those first; new miners come after them)
  const [owned, setOwned] = useState({ basic: '', merge: '' })
  const [ownedSaved, setOwnedSaved] = useState<string | null>(null)
  useEffect(() => { if (st) setOwned({ basic: st.ownedBasic != null ? String(st.ownedBasic) : '', merge: st.ownedMerge != null ? String(st.ownedMerge) : '' }) }, [st?.ownedBasic, st?.ownedMerge]) // eslint-disable-line react-hooks/exhaustive-deps
  const saveOwned = async () => {
    try {
      await adminMutate('upsert', 'rc_collector', { id: 1, owned_basic: owned.basic, owned_merge: owned.merge })
      setOwnedSaved('Saved.'); load()
    } catch (e) { setOwnedSaved(e instanceof Error ? e.message : 'Could not save.') }
  }

  const load = useCallback(async () => {
    const [s, q, f] = await Promise.all([
      adminGet('/api/rollercoin/league?collector=status').catch(() => null),
      supabase.from('daily_bonus_quests').select('end_date, bonus').order('end_date', { ascending: false }).limit(1).maybeSingle(),
      supabase.from('change_history').select('id, table_name, action, record_name, changes, created_at').eq('changed_by', 'collector').order('created_at', { ascending: false }).limit(60),
    ])
    setSt(s); setQuest((q.data as any) ?? null); setFeed((f.data as Entry[]) ?? [])
  }, [])
  useEffect(() => { load() }, [load])

  const run = async (part: 'stats' | 'quests' | 'miners' | 'events' | 'recipes', full = false) => {
    setRunning(part); setMsg(null)
    try {
      const r = await adminGet(part === 'stats' ? '/api/rollercoin/league?collect=1&force=1' : `/api/rollercoin/league?collect=${part}${full ? '&full=1' : ''}`)
      if (part === 'stats') setMsg(r?.ok ? { ok: true, text: `Collected ${r.leagues} leagues.` } : { ok: false, text: r?.reason || r?.error || 'Did not collect.' })
      else if (part === 'quests') setMsg(r?.ok ? { ok: true, text: r.already ? 'Today\'s quest was already saved.' : `Saved today's quest: ${r.title}.` } : { ok: false, text: r?.reason || r?.error || 'Did not collect.' })
      else if (part === 'recipes') setMsg(r?.ok ? { ok: true, text: [
        r.added + r.changed ? `Saved ${r.added} new and ${r.changed} updated recipes (${r.miners.slice(0, 6).join(', ')}${r.miners.length > 6 ? '…' : ''}).` : 'No new recipes.',
        `Read ${r.pages} page${r.pages === 1 ? '' : 's'}.`,
        r.missing?.length ? `For miners the site doesn't have yet: ${r.missing.slice(0, 5).join(', ')}${r.missing.length > 5 ? '…' : ''} (add the miners first, then run this again).` : '',
      ].filter(Boolean).join(' ') } : { ok: false, text: r?.reason || r?.error || 'Did not collect.' })
      else if (part === 'events') setMsg(r && (r.ok || r.saved?.length) ? { ok: !r.errors?.length, text: [
        r.saved?.length ? `Saved ${r.saved.map((x: any) => `${x.kind}: ${x.name}`).join(', ')}.` : 'Nothing new to save.',
        r.skipped?.length ? `Already saved: ${r.skipped.join(', ')}.` : '', r.errors?.length ? `Problems: ${r.errors.join('; ')}` : '',
      ].filter(Boolean).join(' ') } : { ok: false, text: r?.reason || r?.error || r?.errors?.join('; ') || 'Did not collect.' })
      else setMsg(r?.ok ? { ok: !r.skipped?.length, text: [
        r.added.length || r.filled.length ? `Added ${r.added.length} miner${r.added.length === 1 ? '' : 's'}${r.added.length ? ` (${r.added.slice(0, 8).join(', ')}${r.added.length > 8 ? '…' : ''})` : ''}${r.filled.length ? `, new rarities for ${r.filled.length}` : ''}.` : 'No new miners.',
        `Read ${r.pages} page${r.pages === 1 ? '' : 's'}.`,
        r.skipped?.length ? `Couldn't read ${r.skipped.length}: ${r.skipped.slice(0, 6).join('; ')}${r.skipped.length > 6 ? '…' : ''}` : '',
        r.waiting?.length ? `RollerCoin's Collection doesn't list these merge rarities yet: ${r.waiting.slice(0, 5).join('; ')}${r.waiting.length > 5 ? '…' : ''}.` : '',
      ].filter(Boolean).join(' ') } : { ok: false, text: r?.reason || r?.error || 'Did not collect.' })
      load()
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Failed.' }) } finally { setRunning(null) }
  }

  const questToday = quest && new Date(quest.end_date).getTime() > Date.now()
  const parts = [
    { key: 'stats' as const, icon: Radio, title: 'Live league stats', at: st?.lastOkAt, schedule: 'While Earnings is in use: when it opens, on refresh or a username fetch (at most every 5 minutes site-wide)',
      detail: st?.lastOkAt ? `${st.leagues ?? '?'} leagues · rewards, block times and Google Sheets updated` : 'Not collected yet.', good: !!st?.lastOkAt },
    { key: 'quests' as const, icon: Sparkles, title: 'Daily bonus quest', at: st?.questAt, schedule: 'Every day at 8:01 AM (UTC+8), retrying every 5 minutes until 8:31 if RollerCoin is late',
      detail: questToday ? `Today: ${questTitle(quest!.bonus)} · ${quest!.bonus.rewards.map(rewardText).join(' + ')}` : 'Today\'s quest isn\'t saved yet.', good: !!questToday },
    { key: 'miners' as const, icon: Zap, title: 'New miners', at: st?.minersAt, schedule: 'Every day at 11:01 PM (UTC+8), retrying every 5 minutes until 11:31 if RollerCoin is late',
      detail: st?.minersAt ? `Up to date · found new miners ${ago(st.minersAt)}` : 'Hasn\'t found new miners yet.', good: true },
    { key: 'recipes' as const, icon: Merge, title: 'Merge recipes', at: st?.recipesAt, schedule: 'Every day at 11:01 PM (UTC+8), after new miners, retrying every 5 minutes until 11:31 if RollerCoin is late',
      detail: st?.recipesAt ? `Up to date · found new recipes ${ago(st.recipesAt)}` : 'Hasn\'t found new recipes yet.', good: true },
    { key: 'events' as const, icon: CalendarDays, title: 'Events', at: st?.eventsAt, schedule: 'Every day at 11:01 PM (UTC+8), checking every 5 minutes until 11:31; each event type stops once saved, so one that starts late is still caught',
      detail: st?.eventsAt ? `Last saved an event ${ago(st.eventsAt)}` : 'Hasn\'t saved an event yet.', good: true },
  ]

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Bot className="h-5 w-5 text-purple-400" />
          <h3 className="font-display font-semibold text-white">Auto updates</h3>
        </div>
        <button type="button" onClick={load} className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white"><RefreshCw className="h-3.5 w-3.5" />Refresh</button>
      </div>

      {/* the collector login */}
      <Card padding="sm">
        <p className={`text-sm ${!st ? 'text-slate-400' : !st.hasLogin ? 'text-amber-300' : st.status === 'expired' ? 'text-red-400' : 'text-green-400'}`}>
          {!st ? 'Checking the collector login…'
            : !st.hasLogin ? 'No collector login: nothing updates by itself. Set one in Block Settings → Live league stats.'
            : st.status === 'expired' ? 'The collector login expired: set a new one in Block Settings → Live league stats.'
            : `Collector login working${st.lastError ? ` · last note: ${st.lastError}` : ''}`}
        </p>
      </Card>

      {/* each part: when it runs, when it last did, run it now */}
      <Carousel items={parts} minWidth={260} gap={12} keyOf={p => p.key} label="part" render={p => (
          <Card padding="sm" className="flex h-full flex-col gap-2">
            <div className="flex items-center gap-2">
              <p.icon className="h-4 w-4 text-purple-300" />
              <p className="text-sm font-semibold text-white">{p.title}</p>
            </div>
            <p className={`text-xs ${p.good ? 'text-slate-300' : 'text-amber-300'}`}>{p.detail}</p>
            <p className="text-[11px] text-slate-500">{p.schedule}</p>
            <p className="text-[11px] text-slate-500">{p.key === 'miners' ? 'Last found new miners' : p.key === 'recipes' ? 'Last found new recipes' : p.key === 'events' ? 'Last saved an event' : p.key === 'quests' ? 'Last collected by itself' : 'Last collected'}: {ago(p.at)}</p>
            {/* miners the collector account owns: RollerCoin lists those first, so new ones are looked for after them */}
            {p.key === 'miners' && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                <label className="flex items-center gap-1">Basic <input value={owned.basic} inputMode="numeric" onChange={e => { setOwned(o => ({ ...o, basic: e.target.value.replace(/\D/g, '') })); setOwnedSaved(null) }}
                  className="h-7 w-16 rounded-md border border-slate-700 bg-tint-0f0b17 px-1.5 text-white focus:border-purple-500 focus:outline-none" /></label>
                <label className="flex items-center gap-1">Merge <input value={owned.merge} inputMode="numeric" onChange={e => { setOwned(o => ({ ...o, merge: e.target.value.replace(/\D/g, '') })); setOwnedSaved(null) }}
                  className="h-7 w-16 rounded-md border border-slate-700 bg-tint-0f0b17 px-1.5 text-white focus:border-purple-500 focus:outline-none" /></label>
                <button type="button" onClick={saveOwned} className="h-7 rounded-md border border-slate-700 px-2 font-semibold hover:border-purple-500/50 hover:text-white">Save</button>
                {ownedSaved && <span className="text-[11px] text-slate-400">{ownedSaved}</span>}
              </div>
            )}
            <div className="mt-auto flex flex-wrap gap-2 pt-1">
              <button type="button" onClick={() => run(p.key)} disabled={!!running || !st?.hasLogin}
                className="inline-flex h-8 w-fit items-center gap-1.5 rounded-lg border border-slate-700 px-3 text-xs font-semibold text-slate-300 transition hover:border-purple-500/50 hover:text-white disabled:opacity-40">
                <Play className={`h-3.5 w-3.5 ${running === p.key ? 'animate-pulse' : ''}`} />{running === p.key ? 'Running…' : 'Run now'}
              </button>
              {(p.key === 'miners' || p.key === 'recipes') && (
                <button type="button" onClick={() => run(p.key as 'miners' | 'recipes', true)} disabled={!!running || !st?.hasLogin} title={p.key === 'miners' ? 'Reads every Basic page (about 80 requests, a minute or two) to find any miner the site is missing' : 'Reads every recipe page (a few hundred requests, a few minutes) to find any recipe the site is missing'}
                  className="inline-flex h-8 w-fit items-center gap-1.5 rounded-lg border border-slate-700 px-3 text-xs font-semibold text-slate-300 transition hover:border-purple-500/50 hover:text-white disabled:opacity-40">
                  <RefreshCw className="h-3.5 w-3.5" />Check all
                </button>
              )}
            </div>
          </Card>
        )} />
      {msg && <p className={`text-xs ${msg.ok ? 'text-green-400' : 'text-red-400'}`}>{msg.text}</p>}

      {/* what it changed */}
      <div className="space-y-3">
        <h4 className="font-display text-sm font-semibold text-white">What it changed</h4>
        {feed === null ? <Spinner label="Loading…" className="py-8" />
          : feed.length === 0 ? <Card><p className="py-6 text-center text-sm text-slate-400">No automatic changes yet. Reward changes, new miners and daily quests it saves show here.</p></Card>
          : feed.map(e => <FeedItem key={e.id} e={e} />)}
      </div>
    </div>
  )
}

function FeedItem({ e }: { e: Entry }) {
  const c = e.changes ?? {}
  let icon = <CheckCircle className="h-4 w-4 text-green-400" />, title = e.record_name ?? e.table_name
  let body: React.ReactNode = null
  if (e.table_name === 'miners' && c.recipes) {
    icon = <Merge className="h-4 w-4 text-purple-300" />
    title = `${(c.added ?? 0) + (c.updated ?? 0)} merge recipe${(c.added ?? 0) + (c.updated ?? 0) === 1 ? '' : 's'} (${c.added ?? 0} new, ${c.updated ?? 0} updated)`
    body = <div className="flex flex-wrap gap-1.5">{(c.miners ?? []).map((n: string) => <span key={n} className="rounded-md bg-slate-800 px-2 py-0.5 text-xs text-slate-200">{n}</span>)}</div>
  } else if (e.table_name === 'miners') {
    icon = <Zap className="h-4 w-4 text-purple-300" />
    const added: string[] = c.added ?? [], updated: string[] = c.updated ?? []
    title = `${added.length} new miner${added.length === 1 ? '' : 's'}${updated.length ? ` · new rarities for ${updated.length}` : ''}`
    body = (
      <div className="flex flex-wrap gap-1.5">
        {added.map(n => <span key={n} className="rounded-md bg-slate-800 px-2 py-0.5 text-xs text-slate-200">{n}</span>)}
        {updated.map(n => <span key={`u${n}`} className="rounded-md border border-slate-700 px-2 py-0.5 text-xs text-slate-400">{n} (new rarity)</span>)}
      </div>
    )
  } else if (e.table_name === 'block_rewards') {
    icon = <Radio className="h-4 w-4 text-amber-300" />
    const ch: { league: string; currency: string; previous: number; next: number }[] = c.reward_changes ?? []
    title = `${ch.length} block reward change${ch.length === 1 ? '' : 's'}`
    body = (
      <div className="grid gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
        {ch.map((x, i) => (
          <span key={i} className="flex items-center gap-1.5 text-slate-300">
            <img src={RC.currencyIcon(x.currency as any)} alt="" className="h-3.5 w-3.5" />
            <b className="text-white">{x.league}</b> {x.currency.toUpperCase()}: {fmtReward(x.previous)} → <span className={x.next > x.previous ? 'text-green-400' : 'text-red-400'}>{fmtReward(x.next)}</span>
          </span>
        ))}
      </div>
    )
  } else if (e.table_name === 'event_data') {
    icon = <CalendarDays className="h-4 w-4 text-sky-300" />
    title = `${c.isNew ? 'New event' : 'Event updated'} · ${e.record_name ?? ''}`
    const bits = [c.levels && `${c.levels} levels`, c.tasks && `${c.tasks} tasks`, c.rewards && `rewards for ${c.rewards} places`, c.offers && `${c.offers} votes`].filter(Boolean)
    body = bits.length ? <p className="text-xs text-slate-400">{bits.join(' · ')} · pictures from RollerCoin. Check it in the Events tab.</p> : null
  } else if (e.table_name === 'daily_bonus_quests') {
    icon = <Sparkles className="h-4 w-4 text-purple-300" />
    title = `Daily quest: ${e.record_name ?? ''}`
  } else if (e.action === 'error') {
    icon = <AlertTriangle className="h-4 w-4 text-red-400" />
  }
  return (
    <Card padding="sm">
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 shrink-0">{icon}</span>
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-semibold text-white">{title}</p>
            <span className="text-[11px] text-slate-500" title={new Date(e.created_at).toLocaleString()}>{when(e.created_at)}</span>
          </div>
          {body}
        </div>
      </div>
    </Card>
  )
}

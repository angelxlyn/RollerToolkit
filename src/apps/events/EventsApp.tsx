import { tidyRewardLabels } from '../../lib/rcEvents'
import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, ExternalLink, RefreshCw, Clock, History, ArrowLeft, ChevronRight } from 'lucide-react'
import { LOCAL_ADMIN, localRows } from '../../lib/localAdmin'
import { supabase } from '../../lib/supabase'
import { kindOf, type EventItem } from './eventTypes'
import { Carousel } from '../../components/Carousel'
import FreonBanner from './details/FreonBanner'
import type { FreonData } from '../../lib/rcFreon'
import { noteServerTime, serverNow } from '../../lib/serverTime'
import { rcImg } from '../../lib/rcImage'
import { cn } from '../../lib/utils'
import { Button } from '../../components/ui/Button'
import { Pager } from '../../components/Pager'

/**
 * Events: every RollerCoin event running now (automatic, from the public
 * schedule) as cards; the selected one opens its detailed view below.
 * Detailed views live in ./details and are picked by event type in ./eventTypes;
 * new event types still show with the basic view.
 */

interface LiveEvent { active: boolean; type: string; eventId: string | null; name: string; start: string | null; end: string | null; path: string | null }
interface SavedEvent { id: string; type: string; name: string; start_date: string | null; end_date: string | null; data: unknown }

const RC = 'https://rollercoin.com'
/** the pictures an admin saved with the event's details (RollerCoin's schedule has none):
 *  `cardBanner` for the event's card in Current events, `banner` for its details */
const pic = (v: unknown): string | null => (typeof v === 'string' && /^https:\/\//.test(v) ? rcImg(v) : null)
const bannerOf = (e: EventItem): string | null => pic((e.data as { banner?: unknown } | null)?.banner)
const cardBannerOf = (e: EventItem): string | null => pic((e.data as { cardBanner?: unknown } | null)?.cardBanner) ?? bannerOf(e)

function countdown(ms: number) {
  if (ms <= 0) return '0s'
  const s = Math.floor(ms / 1000)
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60
  if (d) return `${d}d ${h}h ${m}m ${sec}s`
  if (h) return `${h}h ${m}m ${sec}s`
  return `${m}m ${sec}s`
}
const dateText = (iso: string) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

export default function EventsApp() {
  const [live, setLive] = useState<LiveEvent[] | null>(null)
  const [saved, setSaved] = useState<SavedEvent[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [now, setNow] = useState(serverNow())
  const [selected, setSelected] = useState<string | null>(null)   // nothing open at first: just the event banners
  const [view, setView] = useState<'current' | 'history'>('current')


  const load = async () => {
    setLoading(true); setError(null)
    try {
      const t0 = Date.now()
      const r = await fetch('/api/rollercoin/events')
      const j = await r.json().catch(() => ({}))   // a cut-off or empty response: treated as a failed load below
      noteServerTime(j.serverTime, t0, Date.now())   // count down on RollerCoin's clock, not the device's
      setNow(serverNow())
      if (!r.ok || !Array.isArray(j.events)) throw new Error(j.error ?? 'Could not load events')
      setLive(j.events ?? [])
    } catch { setError('Couldn\'t reach RollerCoin\'s event schedule right now. Try refreshing in a moment.'); setLive([]) } finally { setLoading(false) }
    if (LOCAL_ADMIN) { setSaved(localRows<SavedEvent>('event_data').filter(r => r.type !== 'season_pass').map(r => ({ ...r, data: tidyRewardLabels(r.data) }))); return }
    supabase.from('event_data').select('id, type, name, start_date, end_date, data')
      .neq('type', 'season_pass')
      .gt('end_date', new Date(serverNow()).toISOString())   // events saved without an end date never show
      .then(({ data }) => setSaved(((data as any[]) ?? []).map(r => ({ ...r, data: tidyRewardLabels(r.data) }))), () => {})
  }
  useEffect(() => {
    load()
    const t = setInterval(() => setNow(serverNow()), 1000)
    return () => clearInterval(t)
  }, [])

  // running events from RollerCoin + events an admin saved data for (still ongoing)
  const events: EventItem[] = useMemo(() => {
    const byId = new Map<string, EventItem>()
    for (const e of live ?? []) {
      if (!e.active || (e.end && new Date(e.end).getTime() <= now)) continue
      const id = e.eventId ?? `${e.type}-${e.start}`
      byId.set(id, { id, type: e.type, name: e.name, start: e.start, end: e.end, path: e.path, data: null })
    }
    for (const s of saved) {
      if (!s.end_date || new Date(s.end_date).getTime() <= now) continue
      const cur = byId.get(s.id)
      byId.set(s.id, cur ? { ...cur, data: s.data } : { id: s.id, type: s.type, name: s.name, start: s.start_date, end: s.end_date, path: null, data: s.data })
    }
    return [...byId.values()].sort((a, b) => (a.end ? new Date(a.end).getTime() : Infinity) - (b.end ? new Date(b.end).getTime() : Infinity))
  }, [live, saved, Math.floor(now / 60000)]) // eslint-disable-line react-hooks/exhaustive-deps

  const current = events.find(e => e.id === selected) ?? null
  // click an event to open its details; click it again to close them
  const pick = (id: string) => setSelected(cur => (cur === id ? null : id))

  const tabBtn = (on: boolean) => cn('flex items-center gap-1.5 px-3 py-2 text-xs font-semibold transition', on ? 'choice-on' : 'text-slate-400 hover:text-white')
  const switcher = (
    <div role="tablist" aria-label="Events" className="inline-flex overflow-hidden rounded-xl border border-slate-700">
      <button type="button" role="tab" aria-selected={view === 'current'} onClick={() => setView('current')} className={tabBtn(view === 'current')}>
        <CalendarDays className="h-3.5 w-3.5" />Current Events{live && <span className={view === 'current' ? 'text-white/70' : 'text-slate-500'}>{events.length}</span>}
      </button>
      <button type="button" role="tab" aria-selected={view === 'history'} onClick={() => setView('history')} className={tabBtn(view === 'history')}>
        <History className="h-3.5 w-3.5" />Event History
      </button>
    </div>
  )

  if (view === 'history') return (
    <div className="h-full overflow-y-auto p-4 space-y-4 text-slate-200">
      <div className="flex items-center gap-2">{switcher}</div>
      <EventHistory now={now} />
    </div>
  )

  return (
    <div className="h-full overflow-y-auto p-4 space-y-4 text-slate-200">
      <div className="flex items-center gap-2">
        {switcher}
        <button type="button" onClick={load} title="Refresh" className="ml-auto p-1 rounded text-slate-400 hover:text-white">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>


      {/* the saved events still show without RollerCoin's schedule: the note is only for an empty page */}
      {error && !events.length && <p className="text-sm text-amber-300">{error}</p>}
      {!live && !error && <p className="text-sm text-slate-500">Loading…</p>}
      {live && !events.length && !error && <p className="text-sm text-slate-400">No event is running right now.</p>}

      {events.length > 0 && (
        // one row: as many cards as fit; more slide in with the arrows and dots underneath
        <Carousel items={events} minWidth={220} keyOf={e => e.id} label="event" render={e => {
            const k = kindOf(e.type)
            const start = e.start ? new Date(e.start).getTime() : null, end = e.end ? new Date(e.end).getTime() : null
            const upcoming = start !== null && start > now
            const pct = start && end && !upcoming ? Math.min(100, Math.max(0, ((now - start) / (end - start)) * 100)) : null
            const on = current?.id === e.id
            const banner = cardBannerOf(e)
            return (
              <div key={e.id} role="button" tabIndex={0} onClick={() => pick(e.id)} onKeyDown={ev => { if (ev.key === 'Enter') pick(e.id) }}
                title={e.name} aria-label={e.name} aria-expanded={on}
                className={`relative h-full overflow-hidden text-left rounded-xl border p-3 transition cursor-pointer ${on ? 'border-purple-400/70 bg-purple-500/10' : 'border-slate-700 bg-tint-140f20/80 hover:border-slate-500'}`}>
                {!banner && /freon/i.test(e.type) && (e.data as FreonData | null)?.levels?.some(l => l.station) ? (
                  // the Freon event's card: its cooling stations filling up
                  <div className="-mx-3 -mt-3"><FreonBanner data={e.data as FreonData} /></div>
                ) : banner ? (
                  // the banner says what the event is; no name or type needed
                  <img src={banner} alt={e.name} loading="lazy" className="-mx-3 -mt-3 h-24 w-[calc(100%+1.5rem)] max-w-none object-cover"
                    onError={ev => { ev.currentTarget.style.display = 'none' }} />
                ) : (
                  <div className="flex items-center gap-2">
                    <span className={`h-8 w-8 shrink-0 rounded-lg bg-gradient-to-br ${k.tint} grid place-items-center`}><k.icon className="h-4 w-4 text-white" /></span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{e.name}</p>
                      <p className="text-[11px] text-slate-400">{k.label}</p>
                    </div>
                  </div>
                )}
                {/* the banner shows which event it is; say what kind it is above the timer */}
                {(banner || /freon/i.test(e.type)) && <p className="mt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{k.label} Event</p>}
                <p className={`${banner || /freon/i.test(e.type) ? 'mt-0.5' : 'mt-2'} font-mono text-lg font-bold text-sky-200 tabular-nums`}>
                  {upcoming ? <><span className="text-xs font-sans font-normal text-slate-400">starts in </span>{countdown(start! - now)}</>
                    : end ? countdown(end - now) : '—'}
                </p>
                {pct !== null && (
                  <div className="mt-1.5 h-1 rounded-full bg-white/10 overflow-hidden">
                    <div className={`h-full bg-gradient-to-r ${k.tint}`} style={{ width: `${pct}%` }} />
                  </div>
                )}
              </div>
            )
          }} />
      )}

      {current && <EventDetail event={current} now={now} />}
    </div>
  )
}

function EventDetail({ event, now }: { event: EventItem; now: number }) {
  const k = kindOf(event.type)
  const Detail = k.Detail
  const banner = bannerOf(event)
  // the burning and voting events have fixed pages when site_paths isn't present on the saved row
  const link = event.path ? `${RC}${event.path}` : k.label === 'Burning' ? `${RC}/special-event` : k.label === 'Voting' ? `${RC}/voting-event` : null
  const end = event.end ? new Date(event.end).getTime() : null
  const when = (
    <span className="inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 rounded-lg bg-black/60 backdrop-blur-sm border border-white/15 px-3 py-1 text-xs text-white">
      {event.start && event.end && <span className="text-slate-200">{dateText(event.start)} → {dateText(event.end)}</span>}
      {end && <span className="inline-flex items-center gap-1 font-bold"><Clock className="h-3.5 w-3.5" />{end > now ? countdown(end - now) : 'ended'}</span>}
    </span>
  )
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-700 bg-tint-140f20/80 p-4"
      // Freon: its pattern behind the whole box, header included
      style={k.background ? { backgroundImage: `url("${k.background}")`, backgroundSize: '192px', imageRendering: 'pixelated' } : undefined}>
      {/* some views (Puzzle, Progression) need room: below their width the whole box scrolls sideways */}
      <div className={k.minWidth ? 'thin-scroll -m-4 overflow-x-auto p-4' : undefined}>
      <div style={k.minWidth ? { minWidth: k.minWidth } : undefined}>
      {banner ? (
        // the banner names the event: it links to the event on RollerCoin, with its dates on top
        <div className="relative -mx-4 -mt-4 mb-4">
          {/* every banner gets the shape of RollerCoin's event banners (1254 × 120); taller ones (PE) show their middle.
              In a narrow window it keeps enough height for the dates on top (cropping the sides instead) */}
          {link
            ? <a href={link} target="_blank" rel="noreferrer" title={`Open ${event.name} on RollerCoin`}><img src={banner} alt={event.name} className="block aspect-[1254/120] min-h-[84px] w-full object-cover object-center hover:brightness-110 transition" /></a>
            : <img src={banner} alt={event.name} className="block aspect-[1254/120] min-h-[84px] w-full object-cover object-center" />}
          <div className="pointer-events-none absolute inset-x-0 top-2 flex justify-center">{when}</div>
        </div>
      ) : null}
      {Detail
        ? <Suspense fallback={<p className="text-sm text-slate-500">Loading…</p>}><Detail event={event} now={now} /></Suspense>
        : <p className="text-sm text-slate-400">A detailed view for {k.label.toLowerCase()} events isn't ready yet. The countdown above stays up to date.</p>}
      </div>
      </div>
    </section>
  )
}

/* ── Event history: every saved event that has ended ─────────────────── */

// the kinds the history offers (Freon runs for months, so it isn't in the history)
const HISTORY_KINDS = ['Progression', 'Puzzle', 'Race', 'Burning', 'Voting']
const dayText = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })

/**
 * Ended events, newest first. All: one row (a carousel) per kind with its newest events, and "See all" for the
 * rest; or one kind, 24 at a time (Load more, or pages, like the Blog and the Miner Collection). Clicking a card
 * shows that event's details in place of the list, with a way back.
 */
const PER_PAGE = 24          // whole rows of 2, 3 or 4 cards
const ROW_COUNT = 12         // the newest of each kind in the All carousels

function EventHistory({ now }: { now: number }) {
  const [rows, setRows] = useState<EventItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [kind, setKind] = useState<string>('All')
  const [openId, setOpenId] = useState<string | null>(null)
  const [range, setRange] = useState({ start: 0, end: PER_PAGE })
  const [paging, setPaging] = useState<'' | 'more' | 'pages'>('')
  const top = useRef<HTMLDivElement>(null)
  // an opened event's full details (the list only has names, dates and banners)
  const [details, setDetails] = useState<Record<string, unknown>>({})
  const [detailError, setDetailError] = useState<string | null>(null)

  useEffect(() => {
    const keep = (r: { type: string; end_date: string | null }) => !!r.end_date && new Date(r.end_date).getTime() <= serverNow() && HISTORY_KINDS.includes(kindOf(r.type).label)
    if (LOCAL_ADMIN) {
      const local = localRows<SavedEvent>('event_data').filter(keep)
      setDetails(Object.fromEntries(local.map(r => [r.id, tidyRewardLabels(r.data)])))
      setRows(local.map(r => ({ id: r.id, type: r.type, name: r.name, start: r.start_date, end: r.end_date, path: null, data: r.data })).sort((a, b) => b.end!.localeCompare(a.end!)))
      return
    }
    // just what the cards show: the event's details stay on the server until it's opened (they're most of the size)
    supabase.from('event_data').select('id, type, name, start_date, end_date, banner:data->>banner, cardBanner:data->>cardBanner')
      .not('type', 'in', '(season_pass,parts_crafting,room_appearances)')
      .lte('end_date', new Date(serverNow()).toISOString())
      .order('end_date', { ascending: false })
      .then(({ data, error: e }) => {
        if (e) { setError('Could not load the event history.'); setRows([]); return }
        const list = (data ?? []) as { id: string; type: string; name: string; start_date: string | null; end_date: string | null; banner: string | null; cardBanner: string | null }[]
        setRows(list.filter(keep).map(r => ({ id: r.id, type: r.type, name: r.name, start: r.start_date, end: r.end_date, path: null, data: { banner: r.banner, cardBanner: r.cardBanner } })))
      }, () => { setError('Could not load the event history.'); setRows([]) })
  }, [])
  // fetch an event's details the first time it's opened
  useEffect(() => {
    if (!openId || details[openId] !== undefined || LOCAL_ADMIN) return
    setDetailError(null)
    supabase.from('event_data').select('data').eq('id', openId).maybeSingle()
      .then(({ data, error: e }) => {
        if (e || !data) { setDetailError('Could not load this event\'s details.'); return }
        setDetails(d => ({ ...d, [openId]: tidyRewardLabels((data as { data: unknown }).data) }))
      }, () => setDetailError('Could not load this event\'s details.'))
  }, [openId]) // eslint-disable-line react-hooks/exhaustive-deps

  const byKind = useMemo(() => {
    const m = new Map<string, EventItem[]>()
    for (const k of HISTORY_KINDS) m.set(k, [])
    for (const e of rows ?? []) m.get(kindOf(e.type).label)?.push(e)
    return m
  }, [rows])
  // another kind: back to its list, from the top
  const choose = (k: string) => { setKind(k); setOpenId(null); setRange({ start: 0, end: PER_PAGE }); setPaging('') }
  const open = rows?.find(e => e.id === openId) ?? null
  const scrollTop = () => requestAnimationFrame(() => top.current?.scrollIntoView({ block: 'start' }))

  if (!rows) return <p className="text-sm text-slate-500">Loading…</p>
  if (error) return <p className="text-sm text-amber-300">{error}</p>
  if (!rows.length) return <p className="text-sm text-slate-400">No ended events saved yet.</p>

  const chip = (label: string, n: number) => (
    <button key={label} type="button" onClick={() => choose(label)} aria-pressed={kind === label}
      className={cn('shrink-0 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-semibold transition', kind === label ? 'border-purple-400/60 bg-purple-500/15 text-white' : 'border-slate-800 text-slate-400 hover:text-white')}>
      {label} <span className="text-slate-500">{n}</span>
    </button>
  )
  const card = (e: EventItem) => {
    const k = kindOf(e.type), banner = cardBannerOf(e)
    return (
      <button key={e.id} type="button" onClick={() => { setOpenId(e.id); scrollTop() }} title={e.name}
        className="flex h-full w-full flex-col overflow-hidden rounded-xl border border-slate-700 bg-tint-140f20/80 text-left transition hover:border-purple-400/50">
        <div className="aspect-[2/1] w-full overflow-hidden">
          {banner
            ? <img src={banner} alt="" loading="lazy" className="h-full w-full object-cover" onError={ev => { ev.currentTarget.style.display = 'none' }} />
            : <div className={`grid h-full w-full place-items-center bg-gradient-to-br ${k.tint}`}><k.icon className="h-10 w-10 text-white/90" /></div>}
        </div>
        <div className="p-3.5">
          <p className="truncate text-[15px] font-semibold text-white">{e.name}</p>
          <p className="text-xs text-slate-400">{e.start ? `${dayText(e.start)} – ` : ''}{dayText(e.end!)}</p>
        </div>
      </button>
    )
  }

  const chips = (
    <div className="flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {chip('All', rows.length)}
      {HISTORY_KINDS.filter(k => byKind.get(k)!.length).map(k => chip(k, byKind.get(k)!.length))}
    </div>
  )

  // one event's details, in place of the list
  if (open) return (
    <div ref={top} className="scroll-mt-4 space-y-3">
      {chips}
      <div className="flex items-center gap-2 text-xs text-slate-400">
        <button type="button" onClick={() => setOpenId(null)} className="inline-flex items-center gap-1.5 font-semibold text-slate-300 transition hover:text-white">
          <ArrowLeft className="h-3.5 w-3.5" />Back to {kind === 'All' ? 'Event History' : `${kind} Events`}
        </button>
        <span className="ml-auto">Ended on <b className="text-slate-200">{dayText(open.end!)}</b></span>
      </div>
      {details[open.id] !== undefined
        ? <EventDetail event={{ ...open, data: details[open.id] }} now={now} />
        : detailError ? <p className="text-sm text-amber-300">{detailError}</p>
        : <p className="text-sm text-slate-500">Loading…</p>}
    </div>
  )

  // All: a row per kind, the newest few in a carousel
  if (kind === 'All') return (
    <div ref={top} className="scroll-mt-4 space-y-5">
      {chips}
      {HISTORY_KINDS.filter(k => byKind.get(k)!.length).map(k => {
        const list = byKind.get(k)!
        return (
          <section key={k} className="space-y-2">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">{k} Events <span className="font-normal normal-case tracking-normal text-slate-500">{list.length}</span></h3>
              {list.length > ROW_COUNT && (
                <button type="button" onClick={() => choose(k)} className="ml-auto inline-flex items-center gap-0.5 text-xs font-semibold text-purple-300 hover:text-purple-200">
                  See all<ChevronRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <Carousel items={list.slice(0, ROW_COUNT)} minWidth={285} gap={16} keyOf={e => e.id} label="event" render={card} />
          </section>
        )
      })}
    </div>
  )

  // one kind: 24 at a time
  const list = byKind.get(kind) ?? []
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE))
  const end = Math.min(range.end, list.length)
  const firstPage = Math.floor(range.start / PER_PAGE) + 1, lastPage = Math.max(firstPage, Math.ceil(end / PER_PAGE))
  const goPage = (p: number) => {
    const st = (Math.min(Math.max(1, p), pages) - 1) * PER_PAGE
    setRange({ start: st, end: st + PER_PAGE }); setPaging('pages'); scrollTop()
  }
  return (
    <div ref={top} className="scroll-mt-4 space-y-4">
      {chips}
      {list.length ? (
        <>
          <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(285px,1fr))]">{list.slice(range.start, end).map(card)}</div>
          <div className="flex flex-col items-center gap-3 pt-2 pb-4">
            <span className="text-xs text-slate-500">Showing {(range.start + 1).toLocaleString()}–{end.toLocaleString()} of {list.length.toLocaleString()}</span>
            {end < list.length && paging !== 'pages' && (
              <Button variant="secondary" size="sm" onClick={() => { setRange(r => ({ ...r, end: r.end + PER_PAGE })); setPaging('more') }}>Load more</Button>
            )}
            {pages > 1 && paging !== 'more' && <Pager first={firstPage} last={lastPage} pages={pages} onPage={goPage} />}
          </div>
        </>
      ) : <p className="text-sm text-slate-400">No ended {kind.toLowerCase()} events saved yet.</p>}
    </div>
  )
}

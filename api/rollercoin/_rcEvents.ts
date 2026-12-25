/**
 * Events saved by the collector (the evening run, 11 PM UTC+8, when events start; and the admin's Run now): for each
 * running Race, Puzzle, Progression and Voting event, the same responses the admin's Fetch button reads, read the
 * same way (_eventParsers.js is the admin page's own readers), saved like the admin's Save, pictures included.
 *  - Race, Puzzle and Progression are read once: an event already saved with its details is left alone (the admin's
 *    edits stay). Voting is read again when its saved copy is over 2 hours old (the vote list changes).
 *  - Pictures the admin set are kept; missing ones come from RollerCoin (the event's own files, the home page banners).
 *  - The collector account's own progress in the responses is never saved.
 */
import { createServiceSupabase } from './_supabase.js'
import { rcGet } from './_rollercoin.js'
import { rcGetAuthed } from './_collector.js'
import { parseRace, parseProgression, parseVotingEvent, mergeVoting } from './_eventParsers.js'

type Kind = 'race_event' | 'spin_event' | 'progression_event' | 'voting_event'
const KINDS: { kind: Kind; match: RegExp; label: string }[] = [
  { kind: 'progression_event', match: /progression/i, label: 'Progression' },
  { kind: 'spin_event', match: /spin|puzzle/i, label: 'Puzzle' },
  { kind: 'race_event', match: /race/i, label: 'Race' },
  { kind: 'voting_event', match: /voting/i, label: 'Voting' },
]
const kindOf = (t: string) => KINDS.find(k => k.match.test(t))?.kind ?? null
const VOTING_EVERY_MS = 2 * 3600 * 1000

interface Live { type: string; eventId: string | null; name: string; start: string | null; end: string | null }
const text = (v: any): string => (typeof v === 'string' ? v : v?.en ?? Object.values(v ?? {}).find(x => typeof x === 'string') ?? '') as string

/** RollerCoin's public event schedule (the same as /api/rollercoin/events), running ones */
async function liveEvents(): Promise<Live[]> {
  const d = await rcGet('/api/events/config')
  const list = (Array.isArray(d) ? d : [d]).filter(Boolean)
  return list.filter((e: any) => e.active).map((e: any) => ({
    type: String(e.type ?? e.events?.[0]?.type ?? ''),
    eventId: e.events?.[0]?.event_id ?? e.event_id ?? e._id ?? null,
    name: text(e.links?.[0]?.link_name) || text(e.routes?.[0]?.title).replace(/\s*\|\s*RollerCoin\s*$/i, '') || 'RollerCoin event',
    start: e.start_date ?? null, end: e.end_date ?? null,
  }))
}

/** the event's card picture from the home page banners (same as the admin page's cardBannerFrom) */
function cardBanner(banners: any[], kind: Kind): string | null {
  const match = (b: any) => {
    const url = String(b?.url ?? '')
    if (kind === 'spin_event') return /puzzle-event/.test(url)
    if (kind === 'voting_event') return /voting-event/.test(url)
    if (kind === 'race_event') return /tournament|race/i.test(url) || b?.type === 'tournament'
    return b?.type === 'progression_event' || /progression/.test(url)
  }
  const now = Date.now()
  const b = banners.filter(x => x?.active !== false && match(x) && (!x.end_date || new Date(x.end_date).getTime() > now))
    .sort((a, c) => new Date(c.start_date ?? 0).getTime() - new Date(a.start_date ?? 0).getTime())[0]
  const file = b?.images?.desktop || b?.images?.mobile
  return b && file ? `https://static.rollercoin.com/static/img/banners/${b._id}/${file}` : null
}

/** a progression paste on top of what's saved (same as the admin page's mergeProgression) */
function mergeProgression(old: any, add: any) {
  const o = old ?? {}
  return {
    id: add.id ?? o.id ?? null, name: add.name ?? o.name ?? null, start: add.start ?? o.start ?? null, end: add.end ?? o.end ?? null,
    maxLevel: add.maxLevel ?? o.maxLevel ?? null, maxMultiplier: add.maxMultiplier ?? o.maxMultiplier ?? null,
    levels: add.levels?.length ? add.levels : o.levels ?? [], tasks: add.tasks?.length ? add.tasks : o.tasks ?? [],
    multipliers: add.multipliers?.length ? add.multipliers : o.multipliers ?? [], board: add.board?.length ? add.board : o.board ?? [],
  }
}

/** several RollerCoin responses, one after another, as the readers take them (like a paste) */
async function responses(paths: string[]): Promise<string> {
  const out: string[] = []
  for (const p of paths) {
    const r = await rcGetAuthed(p)
    if (!r.ok) throw new Error(r.error)
    out.push(r.text)
    await new Promise(res => setTimeout(res, 250))
  }
  return out.join('\n')
}

export interface EventsRun { ok: boolean; saved: { kind: string; name: string; isNew: boolean }[]; skipped: string[]; errors: string[]; reason?: string }

export async function collectEvents(): Promise<EventsRun> {
  const sb = createServiceSupabase()
  const run: EventsRun = { ok: true, saved: [], skipped: [], errors: [] }
  let live: Live[]
  try { live = await liveEvents() } catch (e) { return { ...run, ok: false, reason: `Could not read RollerCoin's event schedule: ${e instanceof Error ? e.message : e}` } }
  const ours = live.filter(e => kindOf(e.type))
  const { data: savedRows } = await sb.from('event_data').select('id, type, name, start_date, end_date, data, updated_at')
  const saved = (savedRows ?? []) as any[]

  // RollerCoin's schedule (/api/events/config) leaves progression events out even while one runs: ask the progression
  // endpoint itself (what the admin's Fetch button reads), unless a running one is already saved with its details
  const progressionSaved = saved.some(s => kindOf(s.type) === 'progression_event' && s.end_date && new Date(s.end_date).getTime() > Date.now()
    && s.data?.levels?.length && s.data?.tasks?.length)
  if (!ours.some(e => kindOf(e.type) === 'progression_event') && !progressionSaved) {
    try {
      const r = await rcGetAuthed('/api/progression-event/progression-event?')
      const p = r.ok ? parseProgression(r.text) : null
      if (p?.id && p.end && new Date(p.end).getTime() > Date.now()) {
        ours.push({ type: 'progression_event', eventId: String(p.id), name: p.name || 'Progression event', start: p.start ?? null, end: p.end })
      }
    } catch { /* no progression event running (or RollerCoin didn't answer): nothing to add */ }
  }
  if (!ours.length) return run
  let banners: any[] | null = null
  const getBanners = async () => {
    if (banners) return banners
    const r = await rcGetAuthed('/api/game/banners')
    banners = r.ok && Array.isArray(r.json?.data) ? r.json.data : []
    return banners!
  }
  const generic = (s: string | null | undefined) => !s || /^race( event)?$/i.test(s.trim())
  const now = Date.now()

  for (const ev of ours) {
    const kind = kindOf(ev.type)!
    const label = KINDS.find(k => k.kind === kind)!.label
    // the saved copy: by id, else (RollerCoin's schedule and the event's own response can differ) a running one of the same name
    const byName = saved.find(s => s.name === ev.name && kindOf(s.type) === kind && s.end_date && new Date(s.end_date).getTime() > now)
    try {
      if (kind === 'race_event') {
        const old = saved.find(s => s.id === String(ev.eventId)) ?? null
        if (old?.data?.rewards?.length) { run.skipped.push(`${label}: ${old.name}`); continue }
        const race = parseRace(await responses(['/api/tournament', '/api/tournament/all-rewards', '/api/tournament/tasks']))
        const { user: _personal, ...shared } = race
        const id = String(ev.eventId ?? race.id ?? '')
        const end = race.end ?? old?.end_date ?? ev.end
        if (!id || !end) { run.errors.push(`${label}: no id or end time in RollerCoin's answer`); continue }
        // RollerCoin calls every race "Race event": named after the event that started with it ("Better Watch Out Race")
        let name = old?.name ?? (generic(race.name) ? null : race.name)
        if (!name) {
          const start = race.start ? new Date(race.start).getTime() : null
          const partner = start == null ? null : live.find(e => kindOf(e.type) !== 'race_event' && !generic(e.name) && e.start && Math.abs(new Date(e.start).getTime() - start) < 3600 * 1000)
          name = partner ? `${partner.name} Race` : race.name || 'Race'
        }
        const kept = Object.fromEntries(Object.entries(shared).filter(([, v]) => v !== null && v !== undefined && !(Array.isArray(v) && v.length === 0)))
        const od = old?.data ?? {}
        await save(sb, { id, type: 'race_event', name, start_date: race.start ?? old?.start_date ?? ev.start, end_date: end,
          data: { ...od, ...kept, banner: od.banner || race.banner || null, cardBanner: od.cardBanner || cardBanner(await getBanners(), kind) } }, label, !old, run)
        continue
      }

      if (kind === 'voting_event') {
        const old = saved.find(s => s.id === String(ev.eventId)) ?? byName ?? null
        // RollerCoin changes the voting offers daily at 15:00 UTC (11 PM UTC+8): a copy read before 15:01 may still be the
        // day before's (a run right at 15:00 can land a moment before the change), so it's read again on the next try.
        // The schedule's first try is 15:01 (Supabase: '1-31/5 0,15 * * *')
        const dailyChange = new Date(now); dailyChange.setUTCHours(15, 0, 0, 0)
        if (dailyChange.getTime() > now) dailyChange.setUTCDate(dailyChange.getUTCDate() - 1)
        const readAt = old ? new Date(old.updated_at).getTime() : 0
        if (old && now - readAt < VOTING_EVERY_MS && readAt >= dailyChange.getTime() + 60 * 1000) { run.skipped.push(`${label}: ${old.name} (read recently)`); continue }
        const voting = parseVotingEvent(await responses(['/api/progression-event/progression-event?type=voting_event', '/api/market/voting-offers/list']))
        const id = String(ev.eventId ?? voting.id ?? old?.id ?? '')
        const merged = mergeVoting(old?.data, voting)
        const end = ev.end ?? merged.end ?? old?.end_date
        if (!id || !end) { run.errors.push(`${label}: no id or end time`); continue }
        const name = old?.name || ev.name || merged.name || 'Voting event'
        const od = old?.data ?? {}
        await save(sb, { id, type: old?.type ?? ev.type ?? 'voting_event', name, start_date: old?.start_date ?? ev.start ?? merged.start, end_date: end,
          data: { ...merged, name, sides: od.sides ?? [], banner: od.banner ?? null, rewardIcon: od.rewardIcon ?? null,
            cardBanner: od.cardBanner || cardBanner(await getBanners(), kind) } }, label, !old, run)
        continue
      }

      // Puzzle and Progression: one progression-style event
      const old = saved.find(s => s.id === String(ev.eventId)) ?? byName ?? null
      if (old?.data?.levels?.length && old?.data?.tasks?.length) { run.skipped.push(`${label}: ${old.name}`); continue }
      const paths = kind === 'spin_event'
        ? ['/api/progression-event/progression-event?type=spin_event', '/api/events/spin-event/tasks-list', '/api/events/spin-event/progress']
        : ['/api/progression-event/progression-event?', '/api/progression-event/progression-tasks?', '/api/progression-event/progression-multiplier-tasks?']
      const p = parseProgression(await responses(paths))
      const id = String(ev.eventId ?? p.id ?? old?.id ?? '')
      const merged = mergeProgression(old?.data, p)
      const end = ev.end ?? p.end ?? old?.end_date
      if (!id || !end) { run.errors.push(`${label}: no id or end time`); continue }
      const name = old?.name || ev.name || p.name || `${label} event`
      const od = old?.data ?? {}
      const pics: Record<string, string | null> = { banner: od.banner ?? null, cardBanner: od.cardBanner || cardBanner(await getBanners(), kind), rewardIcon: od.rewardIcon ?? null, boardImage: od.boardImage ?? null }
      if (kind === 'spin_event') {
        // the puzzle's own pictures: icon on the level track, picture behind the board, its header
        const c = await rcGetAuthed('/api/events/spin-event/config')
        const f = c.ok ? c.json?.data?.files ?? {} : {}
        pics.rewardIcon ||= f.reward_icon || null; pics.boardImage ||= f.background_img || null; pics.banner ||= f.header_img || null
      }
      // its start: RollerCoin's schedule, else the last 11 PM UTC+8 (15:00 UTC), when events start
      let start = old?.start_date ?? ev.start ?? merged.start
      if (!start) { const d = new Date(); d.setUTCMinutes(0, 0, 0); if (d.getUTCHours() < 15) d.setUTCDate(d.getUTCDate() - 1); d.setUTCHours(15); start = d.toISOString() }
      const { user: _personal, ...shared } = { ...merged, user: null } as any
      await save(sb, { id, type: old?.type ?? ev.type ?? kind, name, start_date: start, end_date: end, data: { ...shared, name, start: shared.start ?? start, ...pics } }, label, !old, run)
    } catch (e) {
      run.errors.push(`${label}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  if (run.errors.length && !run.saved.length) run.ok = false
  return run
}

async function save(sb: any, row: Record<string, any>, label: string, isNew: boolean, run: EventsRun) {
  const { error } = await sb.from('event_data').upsert({ ...row, updated_at: new Date().toISOString() }, { onConflict: 'id' })
  if (error) { run.errors.push(`${label}: ${error.message}`); return }
  run.saved.push({ kind: label, name: row.name, isNew })
  await sb.from('change_history').insert({
    table_name: 'event_data', action: isNew ? 'insert' : 'update', record_id: row.id, record_name: `${label}: ${row.name}`,
    changes: { kind: label, isNew, levels: row.data?.levels?.length ?? null, tasks: row.data?.tasks?.length ?? null, rewards: row.data?.rewards?.length ?? null, offers: row.data?.offers?.length ?? null },
    changed_by: 'collector',
  })
}

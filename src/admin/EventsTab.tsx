import { useEffect, useMemo, useState, useRef } from 'react'
import { CalendarDays, CheckCircle, AlertTriangle, Trash2, Merge, Pencil } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { adminMutate } from '../lib/adminApi'
import { supabase } from '../lib/supabase'
import { serverNow } from '../lib/serverTime'
import { Card } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { parseProgression, type ProgressionData } from '../lib/rcEvents'
import { parseRace } from '../lib/rcRace'
import { parseBurning, parseBurningProgress } from '../lib/rcBurning'
import { parseFreon } from '../lib/rcFreon'
import { parseVotingEvent, mergeVoting, type VotingData } from '../lib/rcVoting'
import { kindOf } from '../apps/events/eventTypes'
import { LOCAL_ADMIN, localRows, localUpsert, localDelete } from '../lib/localAdmin'
import { RcFetchButton } from '../components/RcFetchButton'

interface LiveEvent { type: string; eventId: string | null; name: string; start: string | null; end: string | null }
/** an ISO time as a datetime-local input's value (local time, to the minute) */
const toLocalInput = (iso: string | null) => {
  if (!iso) return ''
  const d = new Date(iso)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
interface SavedRow { id: string; type: string; name: string; start_date: string | null; end_date: string | null; data: any; updated_at: string }

/** event types: each has its own responses, so the admin picks the type first */
const TYPES = [
  { id: 'progression_event', label: 'Progression', match: /progression/i, ready: true },
  { id: 'spin_event', label: 'Puzzle', match: /spin|puzzle/i, ready: true },        // RollerCoin calls the puzzle event spin_event
  { id: 'race_event', label: 'Race', match: /race/i, ready: true },
  { id: 'burning_event', label: 'Burning', match: /burn|system_?sales/i, ready: true },
  { id: 'freon_event', label: 'Freon', match: /freon/i, ready: true },
  { id: 'voting_event', label: 'Voting', match: /voting/i, ready: true },
  { id: 'resource_well_event', label: 'Resource Well', match: /resource_?well/i, ready: false },
] as const
type TypeId = typeof TYPES[number]['id']
const typeOf = (t: string): TypeId | 'other' => (TYPES.find(x => x.match.test(t))?.id ?? 'other')

/**
 * The event's card picture from RollerCoin's home page banners (/api/game/banners): the running banner for that kind
 * of event (by its link or type), newest first. Its picture: static/img/banners/<banner id>/<file>.
 */
function cardBannerFrom(text: string, kind: string): string | null {
  try {
    const list: any[] = JSON.parse(text)?.data ?? []
    const match = (b: any) => {
      const url = String(b?.url ?? '')
      if (kind === 'spin_event') return /puzzle-event/.test(url)
      if (kind === 'voting_event') return /voting-event/.test(url)
      if (kind === 'race_event') return /tournament|race/i.test(url) || b?.type === 'tournament'
      if (kind === 'progression_event') return b?.type === 'progression_event' || /progression/.test(url)
      return false
    }
    const now = Date.now()
    const b = list.filter(x => x?.active !== false && match(x) && (!x.end_date || new Date(x.end_date).getTime() > now))
      .sort((a, c) => new Date(c.start_date ?? 0).getTime() - new Date(a.start_date ?? 0).getTime())[0]
    const file = b?.images?.desktop || b?.images?.mobile
    return b && file ? `https://static.rollercoin.com/static/img/banners/${b._id}/${file}` : null
  } catch { return null }
}

/** a progression event's start: its home page banner's start_date, else the last 15:00 UTC (11 PM UTC+8), when events start */
function progressionStart(bannersText: string): string {
  try {
    const now = Date.now()
    const b = ((JSON.parse(bannersText)?.data ?? []) as any[])
      .filter(x => (x?.type === 'progression_event' || /progression/.test(String(x?.url ?? ''))) && x.start_date && new Date(x.start_date).getTime() <= now && (!x.end_date || new Date(x.end_date).getTime() > now))
      .sort((a, c) => new Date(c.start_date).getTime() - new Date(a.start_date).getTime())[0]
    if (b) return new Date(b.start_date).toISOString()
  } catch { /* no banners: the usual start time */ }
  const d = new Date(); d.setUTCMinutes(0, 0, 0)
  if (d.getUTCHours() < 15) d.setUTCDate(d.getUTCDate() - 1)
  d.setUTCHours(15)
  return d.toISOString()
}

const fmt = (d: string | null) => (d ? new Date(d).toLocaleString() : '?')
const counts = (d: Partial<ProgressionData & VotingData> | null | undefined) =>
  [d?.levels?.length ? `${d.levels.length} levels` : '', d?.offers?.length ? `${d.offers.length} vote${d.offers.length === 1 ? '' : 's'}` : '', d?.tasks?.length ? `${d.tasks.length} tasks` : '', d?.multipliers?.length ? `${d.multipliers.length} multipliers` : '', d?.board?.length ? `${d.board.length} board rewards` : '']
    .filter(Boolean).join(' · ') || 'no details'

/** a paste's parts on top of what's already saved: anything the paste doesn't have is kept */
function mergeProgression(old: Partial<ProgressionData> | null | undefined, add: ProgressionData): ProgressionData {
  const o = (old ?? {}) as Partial<ProgressionData>
  return {
    id: add.id ?? o.id ?? null,
    name: add.name ?? o.name ?? null,
    start: add.start ?? o.start ?? null,
    end: add.end ?? o.end ?? null,
    maxLevel: add.maxLevel ?? o.maxLevel ?? null,
    maxMultiplier: add.maxMultiplier ?? o.maxMultiplier ?? null,
    levels: add.levels?.length ? add.levels : o.levels ?? [],
    tasks: add.tasks?.length ? add.tasks : o.tasks ?? [],
    multipliers: add.multipliers?.length ? add.multipliers : o.multipliers ?? [],
    board: add.board?.length ? add.board : o.board ?? [],
  }
}

/**
 * Admin: paste an event's detailed data once; everyone sees it in Events.
 * Responses can be pasted together or one at a time: a paste with only tasks or multipliers (which
 * don't say which event they're for) is added to a saved event. An event is only saved with an end
 * time, so it disappears from the site when it's over.
 */
export function EventsTab() {
  const { user } = useAuth()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<SavedRow[]>([])
  const [live, setLive] = useState<LiveEvent[]>([])
  const [kind, setKind] = useState<TypeId>('progression_event')
  const [target, setTarget] = useState<string>('')     // eventId of a running event, or '' = from the paste
  const [banner, setBanner] = useState('')             // the event's banner picture (RollerCoin's schedule doesn't include one)
  const [cardBanner, setCardBanner] = useState('')     // the smaller picture on the event's card in Current events
  const [rewardIcon, setRewardIcon] = useState('')     // puzzle: the icon on the level track
  const [boardImage, setBoardImage] = useState('')     // puzzle: the picture behind the board
  const [puz, setPuz] = useState({ event: '', tasks: '', progress: '' })   // puzzle: one box per response
  const [raceBox, setRaceBox] = useState({ tournament: '', rewards: '', tasks: '' })    // race: one box per response
  const [freonBox, setFreonBox] = useState('')                                      // freon: the freon event config
  const [burningBox, setBurningBox] = useState('')                                  // burning: config?event_type=burning
  const [burnLevelsBox, setBurnLevelsBox] = useState('')                            // burning: its progression-event (levels)
  const [votingBox, setVotingBox] = useState({ event: '', list: '' })              // voting: progression-event + daily list
  // voting: the two sides and what each unlocks if it wins (one perk per line)
  const [sides, setSides] = useState([{ name: '', perks: '' }, { name: '', perks: '' }])
  const [prog, setProg] = useState({ event: '', tasks: '', multipliers: '' })   // progression: one box per response
  const [startAt, setStartAt] = useState('')          // progression: its start (RollerCoin's response only has the end), datetime-local
  const [addTo, setAddTo] = useState<string>('')       // saved event id a tasks-only paste goes into
  const [mergeInto, setMergeInto] = useState<Record<string, string>>({})

  // saves merge the paste into the saved event, so nothing is saved until the saved events have loaded
  const savedLoaded = useRef(false)
  const loadSaved = async () => {
    if (LOCAL_ADMIN) { setSaved(localRows<SavedRow>('event_data').filter(r => r.type !== 'season_pass' && r.type !== 'parts_crafting' && r.type !== 'room_appearances')); savedLoaded.current = true; return }
    const { data, error } = await supabase.from('event_data').select('id, type, name, start_date, end_date, data, updated_at')
      .neq('type', 'season_pass').neq('type', 'parts_crafting').neq('type', 'room_appearances')
      .order('end_date', { ascending: false, nullsFirst: true })
    if (error) { savedLoaded.current = false; return }
    setSaved((data as any) ?? [])
    savedLoaded.current = true
  }
  useEffect(() => {
    loadSaved()
    fetch('/api/rollercoin/events').then(r => r.json()).then(j => setLive((j.events ?? []).filter((e: any) => e.active)), () => {})
  }, [])
  const type = TYPES.find(t => t.id === kind)!
  const liveOfType = live.filter(e => typeOf(e.type) === kind)
  const now = serverNow()
  const running = saved.filter(s => s.end_date && new Date(s.end_date).getTime() > now && typeOf(s.type) === kind)
  // running events already saved here but not (or no longer) in RollerCoin's schedule: pickable too, to update them
  const savedOnly: LiveEvent[] = running
    .filter(s => !liveOfType.some(l => String(l.eventId) === s.id || l.name === s.name))
    .map(s => ({ type: s.type, eventId: s.id, name: s.name, start: s.start_date, end: s.end_date }))
  // RollerCoin's schedule and the event's own response use different ids: with one running event of this type,
  // the paste goes to it (so the site shows one card), unless another is picked
  const chosen = liveOfType.find(e => e.eventId === target) ?? savedOnly.find(e => e.eventId === target)
    ?? (target === '' && liveOfType.length === 1 ? liveOfType[0] : null)
  // the saved copy of the chosen event (its pictures are filled in below, to see and change)
  // by id, else by name, but only a saved event that's still running: RollerCoin calls every race "Race event", so an
  // old, ended race of the same name isn't this one (its pictures would come along)
  const chosenSaved = chosen ? (saved.find(s => s.id === String(chosen.eventId))
    ?? saved.find(s => s.name === chosen.name && typeOf(s.type) === kind && !!s.end_date && new Date(s.end_date).getTime() > now) ?? null) : null
  useEffect(() => {
    const d = chosenSaved?.data ?? {}
    setBanner(d.banner ?? ''); setCardBanner(d.cardBanner ?? ''); setRewardIcon(d.rewardIcon ?? ''); setBoardImage(d.boardImage ?? '')
    setSides([0, 1].map(i => ({ name: d.sides?.[i]?.name ?? '', perks: (d.sides?.[i]?.perks ?? []).join('\n') })))
  }, [chosenSaved?.id, chosenSaved?.updated_at]) // eslint-disable-line react-hooks/exhaustive-deps
  const resetPaste = () => { setPuz({ event: '', tasks: '', progress: '' }); setRaceBox({ tournament: '', rewards: '', tasks: '' }); setBurningBox(''); setBurnLevelsBox(''); setFreonBox(''); setVotingBox({ event: '', list: '' }); setProg({ event: '', tasks: '', multipliers: '' }); setStartAt(''); setBanner(''); setCardBanner(''); setRewardIcon(''); setBoardImage('') }
  // the pictures typed now, or the ones already saved with the event
  /** the sides as saved: empty ones left out */
  const sidesData = () => sides.map(sd => ({ name: sd.name.trim(), perks: sd.perks.split('\n').map(x => x.trim()).filter(Boolean) })).filter(sd => sd.name || sd.perks.length)
  const pictures = (old: any, fromPaste?: { banner?: string | null }) => ({
    // typed sides, else the ones already saved (a new paste doesn't wipe them)
    ...(kind === 'voting_event' ? { sides: sidesData().length ? sidesData() : old?.sides ?? [] } : {}),
    banner: banner.trim() || fromPaste?.banner || old?.banner || null,
    cardBanner: cardBanner.trim() || old?.cardBanner || null,
    rewardIcon: rewardIcon.trim() || old?.rewardIcon || null,
    boardImage: boardImage.trim() || old?.boardImage || null,
  })
  const pickKind = (k: TypeId) => { setKind(k); setTarget(''); setAddTo(''); resetPaste(); setDone(null); setError(null) }
  // puzzle has a box per response; the reader takes them all together
  const pasteText = kind === 'spin_event' ? [puz.event, puz.tasks, puz.progress].filter(s => s.trim()).join('\n')
    : kind === 'race_event' ? [raceBox.tournament, raceBox.rewards, raceBox.tasks].filter(s => s.trim()).join('\n')
    : kind === 'burning_event' ? [burningBox, burnLevelsBox].filter(s => s.trim()).join('\n')
    : kind === 'freon_event' ? freonBox
    : kind === 'voting_event' ? [votingBox.event, votingBox.list].filter(s => s.trim()).join('\n')
    : [prog.event, prog.tasks, prog.multipliers].filter(s => s.trim()).join('\n')

  // read the paste as the chosen type only
  const parsed = useMemo(() => {
    if (!pasteText.trim() || !type.ready) return null
    try {
      if (kind === 'race_event') return { race: parseRace(pasteText) }
      // burning: the config and the levels come from two responses, each in its own box (either can be saved alone)
      if (kind === 'burning_event') return { burning: burningBox.trim() ? parseBurning(burningBox) : null, burnLevels: burnLevelsBox.trim() ? parseBurningProgress(burnLevelsBox) : null }
      if (kind === 'freon_event') return { freon: parseFreon(pasteText) }
      if (kind === 'voting_event') return { voting: parseVotingEvent(pasteText) }
      return { ok: parseProgression(pasteText) }
    } catch (e: any) { return { err: e.message as string } }
  }, [pasteText, kind, type.ready])
  const p = parsed && 'ok' in parsed ? parsed.ok : null
  const race = parsed && 'race' in parsed ? parsed.race : null
  // RollerCoin calls every race "Race event": by default it's named after the event that started with it, e.g.
  // "Better Watch Out Race" (as its banner says), pasted or fetched
  const raceName = (() => {
    if (!race) return null
    const generic = (s: string | null | undefined) => !s || /^race( event)?$/i.test(s.trim())
    if (!generic(race.name)) return race.name
    const start = race.start ? new Date(race.start).getTime() : null
    const partner = start == null ? null : live.find(e => typeOf(e.type) !== 'race_event' && !generic(e.name) && e.start && Math.abs(new Date(e.start).getTime() - start) < 3600 * 1000)
    return partner ? `${partner.name} Race` : race.name
  })()
  const burning = parsed && 'burning' in parsed ? parsed.burning : null
  const burnLevels = parsed && 'burnLevels' in parsed ? parsed.burnLevels : null
  const freon = parsed && 'freon' in parsed ? parsed.freon : null
  const voting = parsed && 'voting' in parsed ? parsed.voting : null

  // where a progression paste goes, and what the event will look like after
  const plan = useMemo(() => {
    if (!p) return null
    const pasteId = chosen?.eventId ?? p.id
    let row: SavedRow | null = null
    let reason = ''
    if (pasteId) row = saved.find(s => s.id === String(pasteId)) ?? null
    else {
      // tasks / multipliers only: they don't say which event; add them to a saved event
      const pick = addTo || (running.length === 1 ? running[0].id : '')
      row = saved.find(s => s.id === pick) ?? null
      if (!row) reason = running.length
        ? 'This paste has no event id (it only has tasks or multipliers). Choose the saved event it belongs to.'
        : 'This paste has no event id or end time (it only has tasks or multipliers). Paste the progression-event response too, or first save the event it belongs to.'
    }
    const id = pasteId ? String(pasteId) : row?.id ?? null
    const merged = mergeProgression(row?.data, p)
    const end = chosen?.end ?? p.end ?? row?.end_date ?? null
    if (id && !end && !reason) reason = 'No end time: paste the progression-event response too (it has the start and end), so the event leaves the site when it ends.'
    const eventName = name.trim() || chosen?.name || p.name || row?.name || 'Progression event'
    return { id, row, merged, end, start: (startAt ? new Date(startAt).toISOString() : null) ?? chosen?.start ?? p.start ?? row?.start_date ?? null, eventName, reason, tasksOnly: !pasteId }
  }, [p, chosen, saved, addTo, running, name, startAt])

  const saveRow = async (row: Record<string, any>) => {
    if (!savedLoaded.current) throw new Error("The saved data hasn't loaded yet (or failed to load): reload the page, then try again. Saving now could replace what's saved with only this paste.")
    if (LOCAL_ADMIN) return localUpsert('event_data', row, 'id')
    await adminMutate('upsert', 'event_data', row, { onConflict: 'id' })
  }
  const removeRow = async (id: string) => {
    if (LOCAL_ADMIN) return localDelete('event_data', 'id', id)
    await adminMutate('delete', 'event_data', undefined, { id })
  }
  const log = (id: string, recordName: string, action = 'update') => {
    if (!LOCAL_ADMIN) adminMutate('insert', 'change_history', {
      table_name: 'event_data', action, record_id: id, record_name: recordName, changed_by: user?.email,
    }).catch(err => console.error('Error logging to change_history:', err))
  }

  const saveRace = async () => {
    if (!race) return
    const { user: _personal, ...shared } = race // the admin's own points stay out of the shared copy
    const rawId = chosen?.eventId ?? race.id
    if (!rawId) { setError('Paste the tournament response too (it says which race this is), or pick the running race.'); return }
    const id = String(rawId)
    setBusy(true); setError(null); setDone(null)
    try {
      const old = saved.find(s => s.id === id)
      // what this paste has, on top of what was saved before (e.g. all-rewards pasted later)
      const kept = Object.fromEntries(Object.entries(shared).filter(([, v]) => v !== null && v !== undefined && !(Array.isArray(v) && v.length === 0)))
      const end = race.end ?? old?.end_date ?? chosen?.end ?? null
      if (!end) { setError('No end time yet: paste the tournament response too.'); setBusy(false); return }
      await saveRow({ id, type: 'race_event', name: name.trim() || raceName || old?.name || chosen?.name || 'Race',
        start_date: race.start ?? old?.start_date ?? chosen?.start ?? null, end_date: end,
        data: { ...(old?.data ?? {}), ...kept, ...pictures(old?.data, race) }, updated_at: new Date().toISOString() })
      setDone('Saved. Everyone sees the race goal in the Events app.'); resetPaste(); setName(''); loadSaved()
    } catch (e: any) { setError(e.message ?? 'Could not save') } finally { setBusy(false) }
  }

  const saveBurning = async () => {
    if (!burning && !burnLevels) return
    // the levels have their own id, so they go to the chosen event, the config's event, or the saved
    // burning event that ends at the same time
    const sameEnd = burnLevels?.end ? saved.find(s => typeOf(s.type) === 'burning_event' && s.end_date && new Date(s.end_date).getTime() === new Date(burnLevels.end!).getTime()) : null
    const id = String(chosen?.eventId ?? burning?.id ?? sameEnd?.id ?? (running.length === 1 ? running[0].id : '') ?? '')
    if (!id) { setError('Choose the running Burning event (or paste its config too), so the levels know which event they belong to.'); return }
    setBusy(true); setError(null); setDone(null)
    try {
      const old = saved.find(s => s.id === id)
      const eventName = name.trim() || burning?.name || old?.name || chosen?.name || 'Burning event'
      const end = burning?.end ?? old?.end_date ?? chosen?.end ?? burnLevels?.end ?? null
      if (!end) { setError('No end time yet: paste the burning config too (it has the dates).'); return }
      await saveRow({
        id, type: 'burning_event', name: eventName,
        start_date: burning?.start ?? old?.start_date ?? chosen?.start ?? null,
        end_date: end,
        data: { ...(old?.data ?? {}), ...(burning ?? {}), name: eventName,
          ...(burnLevels ? { progress: burnLevels } : {}),
          banner: banner.trim() || burning?.files.header || old?.data?.banner || null,
          cardBanner: cardBanner.trim() || burning?.files.header || old?.data?.cardBanner || null,
          rewardIcon: rewardIcon.trim() || burning?.files.rewardIcon || old?.data?.rewardIcon || null,
        }, updated_at: new Date().toISOString(),
      })
      log(id, eventName)
      setDone('Saved. Everyone sees the Burning event details in Events.')
      resetPaste(); setName(''); loadSaved()
    } catch (e: any) { setError(e.message ?? 'Could not save') } finally { setBusy(false) }
  }

  const saveFreon = async () => {
    if (!freon) return
    const id = String(chosen?.eventId ?? freon.id ?? '')
    if (!id) { setError('This config has no event id. Choose the running Freon event.'); return }
    if (!freon.end && !chosen?.end) { setError('This config has no end date, so the event would never show.'); return }
    setBusy(true); setError(null); setDone(null)
    try {
      const old = saved.find(s => s.id === id)
      const eventName = name.trim() || freon.name || old?.name || chosen?.name || 'Freon Event'
      await saveRow({
        id, type: 'freon_event', name: eventName,
        start_date: freon.start ?? old?.start_date ?? chosen?.start ?? null,
        end_date: freon.end ?? old?.end_date ?? chosen?.end ?? null,
        data: { ...(old?.data ?? {}), ...freon, name: eventName, ...pictures(old?.data) }, updated_at: new Date().toISOString(),
      })
      log(id, eventName)
      setDone('Saved. Everyone sees the Freon event in Events.')
      resetPaste(); setName(''); loadSaved()
    } catch (e: any) { setError(e.message ?? 'Could not save') } finally { setBusy(false) }
  }

  const saveVoting = async () => {
    if (!voting) return
    const id = String(chosen?.eventId ?? voting.id ?? addTo ?? (running.length === 1 ? running[0].id : '') ?? '')
    if (!id) { setError('Paste progression-event?type=voting_event too (it says which voting event this is), or pick the running Voting event.'); return }
    const old = saved.find(s => s.id === id)
    const merged = mergeVoting(old?.data, voting)
    const end = chosen?.end ?? merged.end ?? old?.end_date ?? null
    if (!end) { setError('No end time yet: paste progression-event?type=voting_event too.'); return }
    setBusy(true); setError(null); setDone(null)
    try {
      const eventName = name.trim() || chosen?.name || merged.name || old?.name || 'Voting event'
      const start = (startAt ? new Date(startAt).toISOString() : null) ?? chosen?.start ?? merged.start ?? old?.start_date ?? null
      await saveRow({
        id, type: chosen?.type ?? old?.type ?? 'voting_event', name: eventName,
        start_date: start, end_date: end,
        data: { ...merged, name: eventName, ...pictures(old?.data) }, updated_at: new Date().toISOString(),
      })
      log(id, eventName)
      setDone(old ? `Updated "${eventName}" (${counts(merged)}).` : 'Saved. Everyone sees the Voting event in Events.')
      resetPaste(); setName(''); setAddTo(''); loadSaved()
    } catch (e: any) { setError(e.message ?? 'Could not save') } finally { setBusy(false) }
  }

  // no paste, just new pictures for the chosen saved event (an emptied box removes that picture)
  const savePictures = async () => {
    if (!chosenSaved) return
    setBusy(true); setError(null); setDone(null)
    try {
      const data = { ...(chosenSaved.data ?? {}), banner: banner.trim() || null, cardBanner: cardBanner.trim() || null,
        ...(kind === 'spin_event' || kind === 'burning_event' || kind === 'voting_event' ? { rewardIcon: rewardIcon.trim() || null } : {}),
        ...(kind === 'spin_event' ? { boardImage: boardImage.trim() || null } : {}),
        ...(kind === 'voting_event' ? { sides: sidesData() } : {}) }
      await saveRow({ ...chosenSaved, data, updated_at: new Date().toISOString() })
      log(chosenSaved.id, chosenSaved.name)
      setDone(kind === 'voting_event' ? `Pictures and sides of "${chosenSaved.name}" saved.` : `Pictures of "${chosenSaved.name}" saved.`)
      loadSaved()
    } catch (e: any) { setError(e.message ?? 'Could not save') } finally { setBusy(false) }
  }

  const save = async () => {
    if (!pasteText.trim()) return savePictures()
    if (race) return saveRace()
    if (burning || burnLevels) return saveBurning()
    if (freon) return saveFreon()
    if (voting) return saveVoting()
    if (!plan || !plan.id || plan.reason) return
    setBusy(true); setError(null); setDone(null)
    try {
      const { user: _personal, ...shared } = { ...plan.merged, user: null } // progress is personal: never in the shared copy
      await saveRow({
        id: plan.id, type: chosen?.type ?? plan.row?.type ?? kind, name: plan.eventName,
        start_date: plan.start, end_date: plan.end,
        data: { ...shared, name: plan.eventName, ...pictures(plan.row?.data) }, updated_at: new Date().toISOString(),
      })
      log(plan.id, plan.eventName)
      setDone(plan.row ? `Added to "${plan.eventName}" (${counts(plan.merged)}).` : 'Saved. Everyone sees it in the Events app.')
      resetPaste(); setName(''); setAddTo('')
      loadSaved()
    } catch (e: any) { setError(e.message ?? 'Could not save') } finally { setBusy(false) }
  }

  const deleteSaved = async (s: SavedRow) => {
    if (!confirm(`Delete the saved details of "${s.name}"${s.end_date ? '' : ' (no end date)'}?`)) return
    try { await removeRow(s.id); log(s.id, s.name, 'delete'); loadSaved() } catch (e: any) { alert(e.message ?? 'Could not delete') }
  }
  // fix a row saved without an event id / end time: move its details into the real event, then remove it
  const mergeSaved = async (from: SavedRow, toId: string) => {
    const to = saved.find(s => s.id === toId)
    if (!to) return
    try {
      const merged = mergeProgression(to.data, { ...mergeProgression(null, from.data ?? {} as ProgressionData), id: to.data?.id ?? to.id, start: to.start_date, end: to.end_date })
      await saveRow({ ...to, data: { ...merged, name: to.name }, updated_at: new Date().toISOString() })
      await removeRow(from.id)
      log(to.id, to.name)
      loadSaved()
    } catch (e: any) { alert(e.message ?? 'Could not merge') }
  }

  const setStart = async (s: SavedRow, local: string) => {
    setError(null); setDone(null)
    try {
      await saveRow({ ...s, start_date: new Date(local).toISOString(), updated_at: new Date().toISOString() })
      setDone(`Start of "${s.name}" saved.`)
      loadSaved()
    } catch (e: any) { setError(e.message ?? 'Could not save the start') }
  }
  const status = (s: SavedRow) => !s.end_date
    ? <span className="text-amber-300">No end date</span>
    : new Date(s.end_date).getTime() > now ? <span className="text-green-400">Running · until {fmt(s.end_date)}</span>
    : <span className="text-slate-500">Ended {fmt(s.end_date)}</span>

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex items-center gap-2 mb-1">
          <CalendarDays className="h-5 w-5 text-purple-400" />
          <h3 className="font-display font-semibold text-white">Event details</h3>
        </div>
        {/* 1. the event type: each type's responses are different */}
        <div className="flex items-center gap-2 flex-wrap mb-3">
          <span className="text-xs text-slate-400">Event type</span>
          {TYPES.map(t => (
            <button key={t.id} type="button" onClick={() => pickKind(t.id)} aria-pressed={kind === t.id}
              className={`px-3 py-1.5 rounded-lg text-xs border transition ${kind === t.id ? 'bg-purple-500/20 border-purple-400/60 text-white' : 'border-slate-700 text-slate-400 hover:text-white'}`}>
              {t.label}{!t.ready && <span className="ml-1 text-[10px] text-slate-500">(soon)</span>}
            </button>
          ))}
        </div>
        {/* 2. which running event (optional) */}
        {type.ready && (
          <label className="block text-xs text-slate-400 mb-3">For
            <select value={chosen?.eventId ?? (target === 'paste' ? 'paste' : '')} onChange={e => setTarget(e.target.value)}
              className="ml-2 h-9 bg-tint-0f0b17 border border-slate-700 rounded-lg px-2.5 text-sm text-slate-100 focus:outline-none focus:border-purple-500">
              <option value={liveOfType.length === 1 ? 'paste' : ''}>Use the event in the paste</option>
              {liveOfType.map(e => <option key={e.eventId ?? e.name} value={e.eventId ?? ''}>{e.name}</option>)}
              {savedOnly.map(e => <option key={`saved-${e.eventId}`} value={e.eventId ?? ''}>{e.name} (saved)</option>)}
            </select>
            {liveOfType.length === 0 && !savedOnly.length && <span className="ml-2 text-slate-500">No {type.label.toLowerCase()} event in RollerCoin's schedule right now.</span>}
          </label>
        )}
        {!type.ready ? (
          <p className="text-xs text-amber-300 flex items-start gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
            <span>{type.label} response names aren't configured yet.</span>
          </p>
        ) : (
        <>
        {/* the same responses, read from RollerCoin with the collector login: the boxes fill in as if pasted */}
        {/* the last response is always the home page's banners: the event's card picture comes from there */}
        {kind === 'spin_event' ? (
          <RcFetchButton paths={['/api/progression-event/progression-event?type=spin_event', '/api/events/spin-event/tasks-list', '/api/events/spin-event/progress', '/api/events/spin-event/config', '/api/game/banners']}
            onLoaded={([event, tasks, progress, config, banners]) => {
              setPuz({ event, tasks, progress }); setDone(null); setError(null)
              // the puzzle's own pictures: the icon on the level track, the picture behind the board, its header
              try {
                const f = JSON.parse(config)?.data?.files ?? {}
                if (f.reward_icon) setRewardIcon(v => v || f.reward_icon)
                if (f.background_img) setBoardImage(v => v || f.background_img)
                if (f.header_img) setBanner(v => v || f.header_img)
              } catch { /* keep what's typed */ }
              const card = cardBannerFrom(banners, 'spin_event'); if (card) setCardBanner(v => v || card)
            }} />
        ) : kind === 'race_event' ? (
          <RcFetchButton paths={['/api/tournament', '/api/tournament/all-rewards', '/api/tournament/tasks', '/api/game/banners']}
            onLoaded={([tournament, rewards, tasks, banners]) => {
              setRaceBox({ tournament, rewards, tasks }); setDone(null); setError(null)
              // this race's own banner (replaces one left from an older race)
              try { const b = JSON.parse(tournament)?.data?.media?.main_banner; if (b) setBanner(b) } catch { /* keep it */ }
              const card = cardBannerFrom(banners, 'race_event'); if (card) setCardBanner(v => v || card)
              // RollerCoin names every race "Race event": name it after the event running with it (same start), e.g.
              // "Better Watch Out Race", as its banner does
              try {
                const t = JSON.parse(tournament)?.data
                const generic = (s: string) => !s || /^race( event)?$/i.test(s.trim())
                const title = String(t?.title?.en ?? '')
                if (generic(title)) {
                  const start = t?.date_from ? new Date(t.date_from).getTime() : null
                  const partner = live.find(e => typeOf(e.type) !== 'race_event' && !generic(e.name) && e.start && start != null && Math.abs(new Date(e.start).getTime() - start) < 3600 * 1000)
                  if (partner) setName(v => v || `${partner.name} Race`)
                }
              } catch { /* keep the name */ }
            }} />
        ) : kind === 'voting_event' ? (
          <RcFetchButton paths={['/api/progression-event/progression-event?type=voting_event', '/api/market/voting-offers/list', '/api/game/banners']}
            onLoaded={([event, list, banners]) => {
              setVotingBox({ event, list }); setDone(null); setError(null)
              const card = cardBannerFrom(banners, 'voting_event'); if (card) setCardBanner(v => v || card)
            }} />
        ) : kind === 'progression_event' ? (
          <RcFetchButton paths={['/api/progression-event/progression-event?', '/api/progression-event/progression-tasks?', '/api/progression-event/progression-multiplier-tasks?', '/api/game/banners']}
            onLoaded={([event, tasks, multipliers, banners]) => {
              setProg({ event, tasks, multipliers }); setDone(null); setError(null)
              const card = cardBannerFrom(banners, 'progression_event'); if (card) setCardBanner(v => v || card)
              // its start (RollerCoin's response only has the end): the banner's start, else the last 11 PM (UTC+8)
              setStartAt(toLocalInput(progressionStart(banners)))
            }} />
        ) : null}
        {kind === 'spin_event' ? (
          <div className="grid gap-3 lg:grid-cols-3">
            {([['event', 'progression-event?type=spin_event'], ['tasks', 'tasks-list'], ['progress', 'progress']] as const).map(([k, label]) => (
              <label key={k} className="block">
                <code className="text-xs text-slate-300">{label}</code>
                <textarea value={puz[k]} onChange={e => { setPuz(v => ({ ...v, [k]: e.target.value })); setDone(null); setError(null) }}
                  placeholder='{"success":true,"data":…}' spellCheck={false}
                  className="mt-1 w-full h-28 bg-tint-0f0b17 border border-slate-700 rounded-xl text-xs font-mono text-slate-200 p-3 focus:outline-none focus:border-purple-500 resize-y placeholder:text-slate-600" />
              </label>
            ))}
          </div>
        ) : (
        <>
        {kind === 'freon_event' ? (
          <div>
            <label className="block">
              <code className="text-xs text-slate-300">freon event config</code>
              <textarea value={freonBox} onChange={e => { setFreonBox(e.target.value); setDone(null); setError(null) }}
                placeholder='{"success":true,"data":{"freon_event":…,"cooling_systems":[…]}}' spellCheck={false}
                className="mt-1 w-full h-40 bg-tint-0f0b17 border border-slate-700 rounded-xl text-xs font-mono text-slate-200 p-3 focus:outline-none focus:border-purple-500 resize-y placeholder:text-slate-600" />
            </label>
            {freon && (
              <div className="mt-3 rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-3 text-sm">
                <p className="text-white font-semibold">{freon.name} <span className="ml-2 text-xs font-normal text-slate-400">{freon.levels.length} levels · {freon.modules.length} modules</span></p>
                <p className="text-xs text-slate-400">Starts {freon.start ? new Date(freon.start).toLocaleString() : '?'} · ends {freon.end ? new Date(freon.end).toLocaleString() : '?'}</p>
              </div>
            )}
          </div>
        ) : kind === 'burning_event' ? (
          <div className="grid gap-3 lg:grid-cols-2 items-start">
            <div>
            <label className="block">
              <code className="text-xs text-slate-300">config?event_type=burning</code>
              <textarea value={burningBox} onChange={e => { setBurningBox(e.target.value); setDone(null); setError(null) }}
                placeholder='{"success":true,"data":{"type":"burning",…}}' spellCheck={false}
                className="mt-1 w-full h-28 bg-tint-0f0b17 border border-slate-700 rounded-xl text-xs font-mono text-slate-200 p-3 focus:outline-none focus:border-purple-500 resize-y placeholder:text-slate-600" />
            </label>
            {burning && (
              <div className="mt-3 rounded-xl border border-orange-500/30 bg-orange-500/5 p-3 text-sm">
                {burning.files.header && <img src={burning.files.header} alt="" className="mb-2 w-full max-h-28 rounded-lg object-cover" />}
                <p className="text-white font-semibold">{burning.name ?? chosen?.name ?? 'Burning event'} <span className="ml-2 text-xs font-normal text-slate-400">{burning.slots ?? '?'} slots · {burning.rewardCurrency ?? 'ECOIN'}</span></p>
                <p className="text-xs text-slate-400">Starts {burning.start ? new Date(burning.start).toLocaleString() : '?'} · ends {new Date(burning.end!).toLocaleString()}</p>
              </div>
            )}
            </div>
            <div>
            <label className="block">
              <code className="text-xs text-slate-300">progression-event (the burning levels)</code>
              <textarea value={burnLevelsBox} onChange={e => { setBurnLevelsBox(e.target.value); setDone(null); setError(null) }}
                placeholder='{"success":true,"data":"eyJldmVudCI6…"}' spellCheck={false}
                className="mt-1 w-full h-28 bg-tint-0f0b17 border border-slate-700 rounded-xl text-xs font-mono text-slate-200 p-3 focus:outline-none focus:border-purple-500 resize-y placeholder:text-slate-600" />
            </label>
            {burnLevels && (
              <div className="mt-2 rounded-xl border border-orange-500/30 bg-orange-500/5 p-3 text-sm">
                <p className="text-white font-semibold">{burnLevels.levels.length} levels <span className="ml-2 text-xs font-normal text-slate-400">{burnLevels.levels[burnLevels.levels.length - 1]?.xp.toLocaleString()} points in total</span></p>
                <p className="text-xs text-slate-400">{burnLevels.levels.slice(0, 4).map(l => `Lvl ${l.level}: ${l.xp.toLocaleString()} → ${l.rewards.map(r => r.label).join(', ') || '—'}`).join(' · ')}{burnLevels.levels.length > 4 ? ' …' : ''}</p>
              </div>
            )}
            </div>
          </div>
        ) : kind === 'voting_event' ? (
          <div className="grid gap-3 lg:grid-cols-2">
            {([['event', 'progression-event?type=voting_event'], ['list', 'list (daily votes — paste one or more)']] as const).map(([k, label]) => (
              <label key={k} className="block">
                <code className="text-xs text-slate-300">{label}</code>
                <textarea value={votingBox[k]} onChange={e => { setVotingBox(v => ({ ...v, [k]: e.target.value })); setDone(null); setError(null) }}
                  placeholder='{"success":true,"data":…}' spellCheck={false}
                  className="mt-1 w-full h-28 bg-tint-0f0b17 border border-slate-700 rounded-xl text-xs font-mono text-slate-200 p-3 focus:outline-none focus:border-purple-500 resize-y placeholder:text-slate-600" />
              </label>
            ))}
          </div>
        ) : kind === 'race_event' ? (
          <div className="grid gap-3 lg:grid-cols-3 mb-1">
            {([['tournament', 'tournament'], ['rewards', 'all-rewards'], ['tasks', 'tasks']] as const).map(([k, label]) => (
              <label key={k} className="block">
                <code className="text-xs text-slate-300">{label}</code>
                <textarea value={raceBox[k]} onChange={e => { setRaceBox(v => ({ ...v, [k]: e.target.value })); setDone(null); setError(null) }}
                  placeholder='{"success":true,"data":…}' spellCheck={false}
                  className="mt-1 w-full h-28 bg-tint-0f0b17 border border-slate-700 rounded-xl text-xs font-mono text-slate-200 p-3 focus:outline-none focus:border-purple-500 resize-y placeholder:text-slate-600" />
              </label>
            ))}
          </div>
        ) : (
          <div className="grid gap-3 lg:grid-cols-3">
            {([['event', 'progression-event'], ['tasks', 'progression-tasks'], ['multipliers', 'progression-multiplier-tasks']] as const).map(([k, label]) => (
              <label key={k} className="block">
                <code className="text-xs text-slate-300">{label}</code>
                <textarea value={prog[k]} onChange={e => { setProg(v => ({ ...v, [k]: e.target.value })); setDone(null); setError(null) }}
                  placeholder='{"success":true,"data":…}' spellCheck={false}
                  className="mt-1 w-full h-28 bg-tint-0f0b17 border border-slate-700 rounded-xl text-xs font-mono text-slate-200 p-3 focus:outline-none focus:border-purple-500 resize-y placeholder:text-slate-600" />
              </label>
            ))}
          </div>
        )}
        </>
        )}
        {(p || race || burning || burnLevels || freon || voting || chosenSaved) && (
          <div className="mt-3 space-y-2">
            {chosenSaved && !pasteText.trim() && (
              <p className="text-xs text-slate-400">
                Editing the saved <b className="text-white">{chosenSaved.name}</b> ({/race/i.test(chosenSaved.type) ? 'race goal' : counts(chosenSaved.data)}).
                Change its pictures below, or paste new responses above to update its details.
              </p>
            )}
            {([
              ['Banner', banner, setBanner, 'banner', 'Optional: the big banner shown when the event is opened (its image address)', 'h-9 max-w-[160px] rounded object-cover'],
              ['Card banner', cardBanner, setCardBanner, 'cardBanner', 'Optional: the smaller picture on the event\'s card in Current events (else the banner)', 'h-9 max-w-[120px] rounded object-cover'],
              ...(kind === 'burning_event' || kind === 'voting_event' ? [
                ['Reward icon', rewardIcon, setRewardIcon, 'rewardIcon', 'Optional: the icon on the level track (its image address)', 'h-9 w-9 object-contain'],
              ] : []),
              ...(kind === 'spin_event' ? [
                ['Reward icon', rewardIcon, setRewardIcon, 'rewardIcon', 'Optional: the icon on the level track (its image address)', 'h-9 w-9 object-contain'],
                ['Board picture', boardImage, setBoardImage, 'boardImage', 'Optional: the picture behind the board of rewards (its image address)', 'h-9 max-w-[120px] rounded object-cover'],
              ] : []),
            ] as [string, string, (v: string) => void, string, string, string][]).map(([label, value, set, key, hint, imgCls]) => (
              <label key={key} className="flex items-center gap-2 text-xs text-slate-400">
                <span className="w-24 shrink-0">{label}</span>
                <input value={value} onChange={e => set(e.target.value)} spellCheck={false}
                  placeholder={((race ? saved.find(x => x.id === String(chosen?.eventId ?? race.id))?.data : (plan?.row ?? chosenSaved)?.data)?.[key] as string) || hint}
                  className="h-9 flex-1 min-w-0 bg-tint-0f0b17 border border-slate-700 rounded-lg px-2.5 text-xs text-slate-100 focus:outline-none focus:border-purple-500 placeholder:text-slate-600" />
                {/^https:\/\/\S+$/.test(value.trim()) && <img src={value.trim()} alt="" className={imgCls} />}
              </label>
            ))}
            {/* voting: the two sides (the same order as each day's two votes) and what each unlocks if it wins */}
            {kind === 'voting_event' && (
              <div className="grid gap-2 pt-1 sm:grid-cols-2">
                {sides.map((sd, i) => (
                  <div key={i} className="space-y-1.5 rounded-lg border border-slate-700 bg-tint-0f0b17/60 p-2.5">
                    <input value={sd.name} onChange={e => setSides(v => v.map((x, j) => j === i ? { ...x, name: e.target.value } : x))}
                      placeholder={i === 0 ? 'Side 1 (left vote), e.g. Naughty Claus' : 'Side 2 (right vote), e.g. Krampus'}
                      className="h-9 w-full bg-tint-0f0b17 border border-slate-700 rounded-lg px-2.5 text-xs text-slate-100 focus:outline-none focus:border-purple-500 placeholder:text-slate-600" />
                    <textarea value={sd.perks} onChange={e => setSides(v => v.map((x, j) => j === i ? { ...x, perks: e.target.value } : x))} rows={3}
                      placeholder={'What it unlocks if it wins, one per line\ne.g. 🎮 5x Game Power for a limited time'}
                      className="w-full resize-y bg-tint-0f0b17 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-100 focus:outline-none focus:border-purple-500 placeholder:text-slate-600" />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        {race && (
          <div className="mt-3 rounded-xl border border-purple-500/30 bg-purple-500/5 p-3 text-sm">
            {race.banner && <img src={race.banner} alt="" className="mb-2 w-full max-h-28 rounded-lg object-cover" title="Banner from the response (used unless you type another)" />}
            {/* the race's name (RollerCoin calls every race "Race event"): typed, or filled in by Fetch */}
            <input value={name} onChange={e => setName(e.target.value)} placeholder={raceName ?? chosen?.name ?? 'Race'} aria-label="Race name"
              className="mb-1.5 h-9 w-full max-w-md bg-tint-0f0b17 border border-slate-700 rounded-lg px-2.5 text-sm font-semibold text-white focus:outline-none focus:border-purple-500" />
            <p className="text-xs text-slate-400">{race.rewards?.length ? <>Rewards for {race.rewards.length} places</> : null}
              {race.qualificationTasks?.length || race.tournamentTasks?.length ? <> · {race.qualificationTasks?.length ?? 0} qualification + {race.tournamentTasks?.length ?? 0} race tasks</> : null}</p>
            <p className="text-xs text-slate-400">Qualify with {race.requiredPoints?.toLocaleString()} points by {race.qualifyUntil ? new Date(race.qualifyUntil).toLocaleString() : '?'} · ends {race.end ? new Date(race.end).toLocaleString() : '?'}</p>
          </div>
        )}
        </>
        )}
        {p && plan && (
          <div className="mt-3 rounded-xl border border-purple-500/30 bg-purple-500/5 p-3 text-sm space-y-2">
            {plan.tasksOnly && running.length > 0 && (
              <label className="flex items-center gap-2 text-xs text-slate-300">Add to
                <select value={addTo || (running.length === 1 ? running[0].id : '')} onChange={e => setAddTo(e.target.value)}
                  className="h-9 bg-tint-0f0b17 border border-slate-700 rounded-lg px-2.5 text-sm text-slate-100 focus:outline-none focus:border-purple-500">
                  {running.length > 1 && <option value="">Choose a saved event…</option>}
                  {running.map(s => <option key={s.id} value={s.id}>{s.name} (until {fmt(s.end_date)})</option>)}
                </select>
              </label>
            )}
            {!plan.tasksOnly && (
              <div className="flex gap-2 items-center flex-wrap">
                <input value={name} onChange={e => setName(e.target.value)} placeholder={plan.eventName}
                  className="h-9 flex-1 min-w-[200px] bg-tint-0f0b17 border border-slate-700 rounded-lg px-2.5 text-sm text-slate-100 focus:outline-none focus:border-purple-500" />
                {/* RollerCoin's progression-event response has only the end: the start is typed here (for the card's time bar) */}
                <label className="flex items-center gap-1.5 text-xs text-slate-400">Starts
                  <input type="datetime-local" value={startAt || toLocalInput(plan.start)} onChange={e => setStartAt(e.target.value)}
                    className={`h-9 bg-tint-0f0b17 border rounded-lg px-2 text-xs text-slate-100 focus:outline-none focus:border-purple-500 [color-scheme:dark] ${plan.start ? 'border-slate-700' : 'border-amber-500/60'}`} />
                </label>
                <span className="text-xs text-slate-400">→ {fmt(plan.end)}</span>
              </div>
            )}
            <p className="text-xs text-slate-300">
              This paste: {counts(p)}
              {plan.row && <> · <b className="text-sky-300">adds to the saved "{plan.row.name}"</b>, which will have {counts(plan.merged)}</>}
              {!plan.row && plan.id && <> · <b className="text-green-300">new event</b></>}
            </p>
            {p.levels.length > 0 && <p className="text-xs text-slate-500">Rewards: {p.levels.slice(0, 4).map(l => `L${l.level} ${l.rewards[0]?.label ?? '—'}`).join(' · ')} …</p>}
            {p.tasks.length > 0 && <p className="text-xs text-slate-500">Tasks: {p.tasks.slice(0, 3).map(t => `${t.title} (+${t.xp})`).join(' · ')}{p.tasks.length > 3 ? ' …' : ''}</p>}
            {p.multipliers.length > 0 && <p className="text-xs text-slate-500">Multipliers: {p.multipliers.slice(0, 3).map(m => `${m.title} (+x${m.perUnit} per ${m.amount} RLT)`).join(' · ')}</p>}
            {plan.reason && <p className="text-xs text-amber-300 flex items-start gap-1.5"><AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />{plan.reason}</p>}
          </div>
        )}
        {voting && (
          <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm space-y-2">
            {!voting.id && !chosen && running.length > 0 && (
              <label className="flex items-center gap-2 text-xs text-slate-300">Add to
                <select value={addTo || (running.length === 1 ? running[0].id : '')} onChange={e => setAddTo(e.target.value)}
                  className="h-9 bg-tint-0f0b17 border border-slate-700 rounded-lg px-2.5 text-sm text-slate-100 focus:outline-none focus:border-purple-500">
                  {running.length > 1 && <option value="">Choose a saved Voting event…</option>}
                  {running.map(s => <option key={s.id} value={s.id}>{s.name} (until {fmt(s.end_date)})</option>)}
                </select>
              </label>
            )}
            {(voting.id || chosen) && (
              <div className="flex gap-2 items-center flex-wrap">
                <input value={name} onChange={e => setName(e.target.value)} placeholder={chosen?.name || voting.name || 'Voting event'}
                  className="h-9 flex-1 min-w-[200px] bg-tint-0f0b17 border border-slate-700 rounded-lg px-2.5 text-sm text-slate-100 focus:outline-none focus:border-purple-500" />
                <label className="flex items-center gap-1.5 text-xs text-slate-400">Starts
                  <input type="datetime-local" value={startAt || toLocalInput(chosen?.start ?? voting.start)} onChange={e => setStartAt(e.target.value)}
                    className={`h-9 bg-tint-0f0b17 border rounded-lg px-2 text-xs text-slate-100 focus:outline-none focus:border-purple-500 [color-scheme:dark] ${(chosen?.start || voting.start) ? 'border-slate-700' : 'border-amber-500/60'}`} />
                </label>
                <span className="text-xs text-slate-400">→ {fmt(chosen?.end ?? voting.end)}</span>
              </div>
            )}
            <p className="text-xs text-slate-300">
              This paste: {counts(voting)}
            </p>
            {voting.offers.map(o => (
              <p key={o.id} className="text-xs text-slate-400">
                <b className="text-white">{o.title}</b>: {o.options.map(opt => `${opt.name} (${opt.price} ${opt.currency})`).join(' vs ')}
              </p>
            ))}
          </div>
        )}
        <div className="mt-3 flex items-center gap-3 flex-wrap">
          <Button onClick={save} loading={busy} disabled={!type.ready || (!pasteText.trim() ? !chosenSaved : (!p && !race && !burning && !burnLevels && !freon && !voting)) || (!!p && (!plan?.id || !!plan?.reason))}>
            {!pasteText.trim() && chosenSaved ? 'Save pictures' : (plan?.row || (voting && !voting.id)) ? 'Add to event' : 'Save event'}
          </Button>
          {parsed && 'err' in parsed && <span className="text-xs text-amber-300 flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" />{parsed.err}</span>}
          {done && <span className="text-xs text-green-400 flex items-center gap-1"><CheckCircle className="h-3.5 w-3.5" />{done}</span>}
          {error && <span className="text-xs text-red-400 flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" />{error}</span>}
        </div>
      </Card>

      <Card>
        <h3 className="font-display font-semibold text-white mb-1">Saved events</h3>
        <p className="text-xs text-slate-500 mb-3">The site only shows events that are still running. One with no end date never shows: add its details to the real event, or delete it.</p>
        {saved.length ? (
          <ul className="divide-y divide-slate-700/50">
            {saved.map(s => {
              const others = saved.filter(o => o.id !== s.id && o.end_date && o.type === s.type)
              return (
                <li key={s.id} className="py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm">
                  <div className="min-w-0">
                    <p className="text-white font-semibold">{s.name} <span className="text-xs font-normal text-slate-500">{kindOf(s.type).label}</span></p>
                    <p className="text-xs">{status(s)} <span className="text-slate-500">· {/race/i.test(s.type) ? 'race goal' : counts(s.data)} · updated {fmt(s.updated_at)}</span></p>
                  </div>
                  <div className="ml-auto flex items-center gap-2">
                    {/* the start sets the card's time bar; progression responses don't include it */}
                    {s.end_date && (
                      <label className="flex items-center gap-1.5 text-xs text-slate-400" title="When the event started (for the time bar on its card)">Starts
                        <input type="datetime-local" defaultValue={toLocalInput(s.start_date)} key={s.start_date ?? 'none'}
                          onBlur={e => { const v = e.target.value; if (v && toLocalInput(s.start_date) !== v) setStart(s, v) }}
                          className={`h-8 bg-tint-0f0b17 border rounded-lg px-2 text-xs text-slate-100 focus:outline-none focus:border-purple-500 [color-scheme:dark] ${s.start_date ? 'border-slate-700' : 'border-amber-500/60'}`} />
                      </label>
                    )}
                    {!s.end_date && others.length > 0 && (
                      <>
                        <select value={mergeInto[s.id] ?? others[0].id} onChange={e => setMergeInto(m => ({ ...m, [s.id]: e.target.value }))}
                          className="h-8 bg-tint-0f0b17 border border-slate-700 rounded-lg px-2 text-xs text-slate-100 focus:outline-none focus:border-purple-500">
                          {others.map(o => <option key={o.id} value={o.id}>{o.name} (until {fmt(o.end_date)})</option>)}
                        </select>
                        <button type="button" onClick={() => mergeSaved(s, mergeInto[s.id] ?? others[0].id)} title="Add its details to that event, then remove this one"
                          className="h-8 px-2.5 rounded-lg border border-sky-500/40 text-xs text-sky-200 hover:bg-sky-500/10 inline-flex items-center gap-1">
                          <Merge className="h-3.5 w-3.5" />Add its data
                        </button>
                      </>
                    )}
                    {typeOf(s.type) !== 'other' && s.end_date && new Date(s.end_date).getTime() > now && (
                      <button type="button" title="Edit: pick it above to change its pictures or paste new details"
                        onClick={() => {
                          const k = typeOf(s.type) as TypeId
                          if (k !== kind) pickKind(k)
                          // the schedule's entry for it if there is one (its id can differ from the saved one), else the saved event
                          const inSchedule = live.find(l => typeOf(l.type) === k && (String(l.eventId) === s.id || l.name === s.name))
                          setTarget(String(inSchedule?.eventId ?? s.id))
                          window.scrollTo({ top: 0, behavior: 'smooth' })
                        }}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-white hover:bg-slate-800">
                        <Pencil className="h-4 w-4" />
                      </button>
                    )}
                    <button type="button" onClick={() => deleteSaved(s)} title="Delete" className="p-1.5 rounded-lg text-slate-500 hover:text-red-400 hover:bg-slate-800">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        ) : <p className="text-sm text-slate-400">No event details saved yet.</p>}
      </Card>
    </div>
  )
}

import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { PawPrint, CheckCircle, AlertTriangle, Info, Plus, Trash2, Pencil, Check, X, ExternalLink, Copy } from 'lucide-react'
import { Card } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { parseHamsterPaste, mergeIntoDb, foldDuplicates, autoGen, byRelease, builderEffects, nonZeroExtras, ABILITY_BUILDER_ICON, BONUS_LABEL, ULT_LABEL, STATS, shownValue, isGoodBonus, bonusText, type BuilderEffect, type BuilderOption, type BuilderSlot, type Ultimate, type Hamster, type HamsterDb, type Stats } from '../lib/rcHamsters'
import { loadHamsterDb, saveHamsterDb } from '../lib/hamsterStore'
import { pushTableToSheets } from '../lib/sheets'
import { EMPTY_DB } from '../lib/rcHamsters'
import { guessSkins, needsSkins } from '../lib/hamsterSkins'
import { rcImg } from '../lib/rcImage'

/**
 * Admin: build the shared hamster database from pasted responses (pets/sets, gym/hamsters-list,
 * pets/user-pets, expeditions/list; several at once, from several players). Each paste adds to it.
 * Generation and base stats can be corrected per hamster. Hamsters can also be added and edited by hand.
 */
export function HamstersTab() {
  const [db, setDb] = useState<HamsterDb>(EMPTY_DB)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // nothing can be saved until the saved hamsters have loaded (saving an empty or half-loaded list would lose data)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    loadHamsterDb()
      // back up what's saved as soon as the tab opens, so the sheet is current even before anything is saved
      .then(d => { setDb(d); setLoaded(true); pushTableToSheets('expedition') })
      .catch(e => setError(`${e instanceof Error ? e.message : 'Could not load hamster database'}. Reload the page before saving anything.`))
  }, [])

  const parsed = useMemo(() => {
    if (!text.trim()) return null
    try { return { ok: parseHamsterPaste(text) } } catch (e: any) { return { err: e.message as string } }
  }, [text])
  const p = parsed && 'ok' in parsed ? parsed.ok : null

  const save = async (next: HamsterDb, msg: string, remove: { hamsters?: string[] } = {}) => {
    if (!loaded) { setError('The saved hamsters haven\'t loaded yet: wait a moment (or reload the page), then try again.'); return }
    setBusy(true); setError(null); setDone(null)
    try {
      await saveHamsterDb(next, remove); setDb(next); setDone(msg)
      // keep the backup sheet up to date (in the background; does nothing until a sheet is set in Google Sheets settings)
      pushTableToSheets('expedition', remove.hamsters?.length ? { hamsters: remove.hamsters } : undefined)
    } catch (e: any) { setError(e.message ?? 'Could not save') } finally { setBusy(false) }
  }
  /** fill in the level skins of hamsters that only have their level 1 picture; how many were found */
  const withGuessedSkins = async (hamsters: Record<string, Hamster>) => {
    const missing = Object.values(hamsters).filter(needsSkins)
    const guesses = await Promise.all(missing.map(async h => [h.id, await guessSkins(h.image)] as const))
    const next = { ...hamsters }
    const names: string[] = []
    for (const [id, skins] of guesses) if (skins) { next[id] = { ...next[id], skins }; names.push(next[id].name) }
    return { hamsters: next, found: names.length, names: names.sort((a, b) => a.localeCompare(b)).join(', '), missed: missing.filter(h => !guesses.find(([id, g]) => id === h.id && g)).map(h => h.name).sort((a, b) => a.localeCompare(b)).join(', ') }
  }
  const add = async () => {
    if (!p) return
    const before = Object.keys(db.hamsters).length
    const pasted = mergeIntoDb(db, p)
    // a hamster added by hand and the same one from RollerCoin become one entry
    const folded = foldDuplicates(pasted.hamsters)
    const merged = { ...pasted, hamsters: folded.hamsters }
    // a sale paste only has the level 1 picture: the other levels' skins are worked out from it
    setBusy(true)
    const { hamsters, found, names } = await withGuessedSkins(merged.hamsters)
    save({ ...merged, hamsters }, `Added. ${Object.keys(merged.hamsters).length - before} new hamster type(s); ${merged.sets.length} sets; ${merged.expeditions.length} expeditions.${found ? ` Found the level skins of: ${names}.` : ''}`, { hamsters: folded.removed })
    setText('')
  }
  // hamsters listed twice (added by hand, then pasted from RollerCoin): made one
  const duplicates = useMemo(() => {
    const { removed } = foldDuplicates(db.hamsters)
    return removed.map(id => db.hamsters[id].name).sort((a, b) => a.localeCompare(b))
  }, [db.hamsters])
  const mergeDuplicates = () => {
    const { hamsters, removed } = foldDuplicates(db.hamsters)
    save({ ...db, hamsters, updatedAt: new Date().toISOString() }, `Merged: ${duplicates.join(', ')}.`, { hamsters: removed })
  }
  const [skinsMsg, setSkinsMsg] = useState<string | null>(null)
  // nothing left to look for (e.g. after a hamster's starting level was fixed): drop an old message too
  const skinsNeeded = Object.values(db.hamsters).some(needsSkins)
  useEffect(() => { if (!skinsNeeded) setSkinsMsg(null) }, [skinsNeeded])
  const findSkins = async () => {
    const missing = Object.values(db.hamsters).filter(needsSkins)
    if (!missing.length) { setSkinsMsg('Every hamster with a picture already has its skins.'); return }
    setBusy(true); setSkinsMsg(`Looking for the skins of ${missing.map(h => h.name).sort((a, b) => a.localeCompare(b)).join(', ')}…`)
    const { hamsters, found, names, missed } = await withGuessedSkins(db.hamsters)
    if (!found) { setBusy(false); setSkinsMsg(`No level skins found for: ${missed}. They may keep one look at every level.`); return }
    setSkinsMsg(null)
    save({ ...db, hamsters, updatedAt: new Date().toISOString() }, `Found the level skins of: ${names}.${missed ? ` Not found: ${missed}.` : ''}`)
  }
  /** a hamster's set is also kept in that set's member list (the Sets tab draws from it) */
  const withSet = (sets: HamsterDb['sets'], id: string, setId: string | null) =>
    sets.map(st => ({ ...st, members: st.id === setId ? [...new Set([...st.members, id])] : st.members.filter(m => m !== id) }))
  const edit = (id: string, patch: Partial<Hamster>, verb = 'Saved') => {
    const sp = db.hamsters[id]
    const sets = 'setId' in patch ? withSet(db.sets, id, patch.setId ?? null) : db.sets
    let hamsters = { ...db.hamsters, [id]: { ...sp, ...patch } }
    if (patch.order != null) hamsters = placeAt(db.hamsters, id, patch.order, hamsters)
    const next = { ...db, sets, hamsters, updatedAt: new Date().toISOString() }
    save(next, `${verb} ${patch.name ?? sp.name}.`)
  }
  const remove = (id: string) => {
    const sp = db.hamsters[id]
    if (!window.confirm(`Delete ${sp.name} from the hamster list?`)) return
    const hamsters = { ...db.hamsters }; delete hamsters[id]
    save({ ...db, hamsters, sets: withSet(db.sets, id, null) }, `Deleted ${sp.name}.`, { hamsters: [id] })
  }
  const addManual = (sp: Hamster) => {
    if (db.hamsters[sp.id]) { setError(`${sp.name} is already in the list.`); return }
    const added = { ...db.hamsters, [sp.id]: sp }
    const hamsters = sp.order != null ? placeAt(added, sp.id, sp.order) : added
    save({ ...db, hamsters, sets: withSet(db.sets, sp.id, sp.setId), updatedAt: new Date().toISOString() }, `Added ${sp.name}.`)
  }
  // each hamster's place in the release order (1 = oldest)
  const rank = new Map(Object.values(db.hamsters).sort(byRelease).map((h, i) => [h.id, i + 1]))
  const move = (id: string, pos: number) => {
    const hamsters = placeAt(db.hamsters, id, pos)
    save({ ...db, hamsters, updatedAt: new Date().toISOString() }, `Moved ${db.hamsters[id].name} to #${hamsters[id].order}.`)
  }

  const list = Object.values(db.hamsters).sort((a, b) => (a.gen ?? 9) - (b.gen ?? 9) || byRelease(a, b))

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex items-center gap-2 mb-1">
          <PawPrint className="h-5 w-5 text-purple-400" />
          <h3 className="font-display font-semibold text-white">Hamsters & expeditions</h3>
        </div>
        <p className="text-xs text-slate-400 mb-3 flex items-start gap-1.5">
          <Info className="h-3.5 w-3.5 mt-0.5 shrink-0 text-purple-400" />
          <span>
            Hamster sets: <code>pets/sets</code> · Gym: <code>gym/hamsters-list</code> · Owned hamsters: <code>pets/user-pets</code> · Expeditions: <code>expeditions/list</code> · Hamster sale: the store offer's Response · Season pass: the rewards list (both add the hamster with its base stats)
          </span>
        </p>
        <textarea value={text} onChange={e => { setText(e.target.value); setDone(null); setError(null) }} spellCheck={false}
          placeholder='{"success":true,"data":{...}}'
          className="w-full h-28 bg-tint-0f0b17 border border-slate-700 rounded-xl text-xs font-mono text-slate-200 p-3 focus:outline-none focus:border-purple-500 resize-y placeholder:text-slate-600" />
        {p && (
          <p className="mt-2 text-xs text-slate-300">
            Found {new Set(p.hamsters.map(s => s.id ?? s.slug)).size} hamster type(s), {p.sets.length} sets, {p.expeditions.length} expeditions.
          </p>
        )}
        <div className="mt-3 flex items-center gap-3 flex-wrap">
          <Button onClick={add} loading={busy} disabled={!p}>Add to database</Button>
          {parsed && 'err' in parsed && <span className="text-xs text-amber-300 flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" />{parsed.err}</span>}
          {done && <span className="text-xs text-green-400 flex items-center gap-1"><CheckCircle className="h-3.5 w-3.5" />{done}</span>}
          {error && <span className="text-xs text-red-400 flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" />{error}</span>}
        </div>
      </Card>

      <AddHamster sets={db.sets} hamsters={db.hamsters} rank={rank} busy={busy} onAdd={addManual} onUpdate={(id, patch) => edit(id, patch, 'Updated')} />

      <Card>
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <h3 className="font-display font-semibold text-white">Hamster types ({list.length})</h3>
          {/* hamsters with only a level 1 picture (from a sale paste): work out the other levels' skins */}
          {duplicates.length > 0 && <button type="button" onClick={mergeDuplicates} disabled={busy}
            title={`Listed twice: ${duplicates.join(', ')}. RollerCoin's entry stays and takes the typed-in ability levels`}
            className="ml-auto rounded-lg border border-amber-500/50 px-2.5 py-1 text-xs text-amber-300 hover:border-amber-400 disabled:opacity-40">
            Merge duplicates ({duplicates.length})
          </button>}
          {Object.values(db.hamsters).some(needsSkins) && <button type="button" onClick={findSkins} disabled={busy}
            title="Works out the level 10–50 skins from the level 1 picture, and keeps them only if every picture loads"
            className="ml-auto rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-purple-300 hover:border-purple-400/60 disabled:opacity-40">
            Find missing skins ({Object.values(db.hamsters).filter(needsSkins).length})
          </button>}
        </div>
        {skinsMsg && <p className="mb-2 text-xs text-slate-400">{skinsMsg}</p>}
        {list.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-slate-400"><tr>
                <th className="text-left py-1.5 pr-2 w-12" title="Release order: 1 = oldest">#</th><th className="text-left py-1.5 pr-2">Hamster</th><th className="text-left px-2">Set</th><th className="px-2">Gen</th>
                <th className="px-2">Health</th><th className="px-2">Strength</th><th className="px-2">Luck</th><th className="px-2">Starts at lvl</th><th />
              </tr></thead>
              <tbody>
                {list.map(s => <HamsterRow key={s.id} s={s} sets={db.sets} rank={rank.get(s.id) ?? 0} total={rank.size} onMove={pos => move(s.id, pos)} onSave={patch => edit(s.id, patch)} onDelete={() => remove(s.id)} />)}
              </tbody>
            </table>
          </div>
        ) : <p className="text-sm text-slate-400">Nothing yet. Paste responses or add a hamster above.</p>}
      </Card>
    </div>
  )
}

/**
 * Put a hamster at a place in the release order (1 = oldest) and number every hamster 1, 2, 3 … from there,
 * so the order stays whole. `base` holds any other changes to keep.
 */
function placeAt(current: Record<string, Hamster>, id: string, pos: number, base: Record<string, Hamster> = current) {
  const ids = Object.values(base).sort(byRelease).map(h => h.id).filter(x => x !== id)
  const at = Math.max(0, Math.min(ids.length, Math.round(pos) - 1))
  ids.splice(at, 0, id)
  return Object.fromEntries(ids.map((hid, i) => [hid, { ...base[hid], order: i + 1 }]))
}

/** a small number box for the release order; it's taken on Enter or when leaving the box */
function OrderInput({ value, max, onCommit, className = '' }: { value: number; max: number; onCommit: (pos: number) => void; className?: string }) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])
  const commit = () => {
    const pos = Math.round(Number(draft))
    if (!draft.trim() || !Number.isFinite(pos) || pos < 1) { setDraft(String(value)); return }
    const clamped = Math.min(pos, max)
    if (clamped !== value) onCommit(clamped); else setDraft(String(value))
  }
  return (
    <input type="text" inputMode="numeric" value={draft} title={`Place in the release order (1 = oldest, ${max} = newest)`} aria-label="Release order"
      onChange={e => setDraft(e.target.value.replace(/[^\d]/g, ''))} onBlur={commit}
      onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setDraft(String(value)); (e.target as HTMLInputElement).blur() } }}
      className={`h-6 w-10 rounded border border-slate-700 bg-tint-0f0b17 px-1 text-center text-[11px] text-slate-200 focus:border-purple-500 focus:outline-none ${className}`} />
  )
}

function HamsterRow({ s, sets, rank, total, onMove, onSave, onDelete }: {
  s: Hamster; sets: HamsterDb['sets']; rank: number; total: number; onMove: (pos: number) => void
  onSave: (p: Partial<Hamster>) => void; onDelete: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [abilitiesOpen, setAbilitiesOpen] = useState(false)
  const abilityCount = Object.keys(nonZeroExtras(s.extras)).length + s.ultimates.length + s.builder.reduce((count, slot) => count + slot.options.length, 0)
  const [ultimates, setUltimates] = useState(s.ultimates)
  const [builder, setBuilder] = useState(() => normalizeBuilder(s.builder))
  const [extras, setExtras] = useState(() => nonZeroExtras(s.extras))
  const [lootItems, setLootItems] = useState(s.lootItems)
  const [name, setName] = useState(s.name)
  const [image, setImage] = useState(s.image ?? '')
  const [blog, setBlog] = useState(s.blog ?? '')
  const saveInfo = () => { onSave({ name: name.trim() || s.name, image: image.trim() || null, blog: cleanLink(blog) }); setEditing(false) }
  const [base, setBase] = useState<Record<string, string>>(() => Object.fromEntries(STATS.map(k => [k, s.base ? String(s.base[k]) : ''])))
  const [lvl, setLvl] = useState(String(s.baseLevel))
  useEffect(() => { setBase(Object.fromEntries(STATS.map(k => [k, s.base ? String(s.base[k]) : '']))); setLvl(String(s.baseLevel)) }, [s.base, s.baseLevel])
  const commitBase = () => {
    if (STATS.some(k => base[k].trim() === '')) return
    const b = Object.fromEntries(STATS.map(k => [k, Number(base[k]) || 0])) as Stats
    if (s.base && STATS.every(k => s.base![k] === b[k]) && String(s.baseLevel) === lvl) return
    onSave({ base: b, baseManual: true, baseLevel: Number(lvl) || 1 })
  }
  useEffect(() => {
    setUltimates(s.ultimates)
    setBuilder(normalizeBuilder(s.builder))
    setExtras(nonZeroExtras(s.extras))
    setLootItems(s.lootItems)
  }, [s])
  const saveAbilities = () => {
    onSave({ ...cleanAbilities({ ultimates, extras, builder }), lootItems })
    setAbilitiesOpen(false)
  }
  const inp = 'w-14 h-7 bg-tint-0f0b17 border border-slate-700 rounded px-1.5 text-center text-slate-100 focus:outline-none focus:border-purple-500'
  return (
    <>
    <tr className="border-t border-slate-800">
      <td className="py-1.5 pr-2 align-middle" title={s.order != null ? 'Release order set in admin' : "Release order from RollerCoin's id"}>
        <OrderInput value={rank} max={total} onCommit={onMove} className={s.order != null ? '' : 'text-slate-400'} />
      </td>
      <td className="py-1.5 pr-2">
        {editing ? (
          <span className="flex items-center gap-1">
            <input value={name} onChange={e => setName(e.target.value)} placeholder="Name" className="h-7 w-32 rounded border border-slate-700 bg-tint-0f0b17 px-1.5 text-slate-100 focus:border-purple-500 focus:outline-none" />
            <input value={image} onChange={e => setImage(e.target.value)} placeholder="Picture link" className="h-7 w-40 rounded border border-slate-700 bg-tint-0f0b17 px-1.5 text-slate-100 focus:border-purple-500 focus:outline-none" />
            <input value={blog} onChange={e => setBlog(e.target.value)} placeholder="Blog link" className="h-7 w-40 rounded border border-slate-700 bg-tint-0f0b17 px-1.5 text-slate-100 focus:border-purple-500 focus:outline-none" />
            <button type="button" onClick={saveInfo} title="Save" className="p-1 text-emerald-400 hover:text-emerald-300"><Check className="h-3.5 w-3.5" /></button>
            <button type="button" onClick={() => { setEditing(false); setName(s.name); setImage(s.image ?? ''); setBlog(s.blog ?? '') }} title="Cancel" className="p-1 text-slate-400 hover:text-white"><X className="h-3.5 w-3.5" /></button>
          </span>
        ) : (
          <span className="group flex items-center gap-2">
            {s.image && <img src={s.image} alt="" className="h-7 w-7 object-contain" loading="lazy" />}
            <span className="text-slate-100">{s.name}</span>
            {s.blog && <a href={s.blog} target="_blank" rel="noopener noreferrer" title="Blog post" className="text-sky-400 hover:text-sky-300"><ExternalLink className="h-3 w-3" /></a>}
            <button type="button" onClick={() => setEditing(true)} title="Edit name, picture and blog link" className="p-0.5 text-slate-500 opacity-0 hover:text-white group-hover:opacity-100"><Pencil className="h-3 w-3" /></button>
          </span>
        )}
      </td>
      <td className="px-2">
        <select value={s.setId ?? ''} onChange={e => onSave({ setId: e.target.value || null })} className="h-7 max-w-[140px] rounded border border-slate-700 bg-tint-0f0b17 px-1 text-slate-100">
          <option value="">—</option>
          {sets.map(st => <option key={st.id} value={st.id}>{st.name}</option>)}
        </select>
      </td>
      <td className="px-2 text-center">
        <select value={s.gen ?? ''} onChange={e => onSave({ gen: Number(e.target.value) as 1 | 2 | 3, genManual: true })}
          className="h-7 bg-tint-0f0b17 border border-slate-700 rounded px-1 text-slate-100">
          {s.gen == null && <option value="">?</option>}
          {[1, 2, 3].map(g => <option key={g} value={g}>{g}</option>)}
        </select>
      </td>
      {STATS.map(k => (
        <td key={k} className="px-2 text-center">
          <input className={inp} inputMode="numeric" value={base[k]} placeholder="?" onChange={e => setBase(b => ({ ...b, [k]: e.target.value }))} onBlur={commitBase} />
        </td>
      ))}
      <td className="px-2 text-center"><input className={inp} inputMode="numeric" value={lvl} onChange={e => setLvl(e.target.value)} onBlur={commitBase} /></td>
      <td className="pl-2 whitespace-nowrap">
        <button type="button" onClick={() => setAbilitiesOpen(open => !open)} title="View and edit abilities"
          className="rounded px-1.5 py-1 text-[10px] text-purple-300 hover:bg-purple-500/10">
          Abilities {abilityCount}
        </button>
        <button type="button" onClick={onDelete} title={`Delete ${s.name}`} className="p-1 text-slate-500 hover:text-red-400"><Trash2 className="h-3.5 w-3.5" /></button>
      </td>
    </tr>
    {abilitiesOpen && (
      <tr className="border-t border-slate-800 bg-tint-100d18">
        <td colSpan={9} className="p-3">
          <div className="space-y-4">
            <AbilitiesEditor ultimates={ultimates} setUltimates={setUltimates} extras={extras} setExtras={setExtras} builder={builder} setBuilder={setBuilder} />

            <div className="flex items-center justify-end gap-3 border-t border-slate-800 pt-3">
              <Button size="sm" onClick={saveAbilities}>Save abilities</Button>
            </div>
          </div>
        </td>
      </tr>
    )}
    </>
  )
}

/** Ultimates, passive abilities and the Ability Builder, as one editor (hamster rows and the manual form) */
function AbilitiesEditor({ ultimates, setUltimates, extras, setExtras, builder, setBuilder }: {
  ultimates: Ultimate[]; setUltimates: Dispatch<SetStateAction<Ultimate[]>>
  extras: Record<string, number>; setExtras: Dispatch<SetStateAction<Record<string, number>>>
  builder: BuilderSlot[]; setBuilder: Dispatch<SetStateAction<BuilderSlot[]>>
}) {
  const [extraDraft, setExtraDraft] = useState<{ code: string; value: string } | null>(null)
  const startExtraDraft = () => {
    setExtraDraft({ code: '', value: '' })
  }
  const saveExtraDraft = () => {
    if (!extraDraft) return
    const code = extraDraft.code.trim()
    const value = Number(extraDraft.value)
    if (!code || !extraDraft.value.trim() || !Number.isFinite(value) || value === 0 || Object.prototype.hasOwnProperty.call(extras, code)) return
    // saved as RollerCoin shows it (a shorter time, rest or buyback always has its minus), so the box shows what's saved
    setExtras(current => ({ ...current, [code]: shownValue(code, value) }))
    setExtraDraft(null)
  }
  return (
    <>
          <section>
            <div className="mb-2 flex items-center justify-between">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-amber-300">Ultimate abilities</h4>
              <button type="button" onClick={() => setUltimates(items => [...items, { code: '', effect: 0, targetCount: 0, energy: 0 }])}
                className="rounded px-2 py-1 text-xs text-purple-300 hover:bg-purple-500/10">+ Add ultimate</button>
            </div>
            {ultimates.length ? (
              <div className="space-y-2">
                {ultimates.map((ability, index) => (
                  <div key={index} className="grid items-end gap-2 rounded-lg border border-slate-800 p-2 sm:grid-cols-[minmax(140px,2fr)_repeat(3,minmax(70px,1fr))_auto]">
                    <FieldLabel text="Code">
                      <CodePicker value={ability.code} options={ULTIMATE_CODES} choose="Choose ultimate…" placeholder="new code, e.g. fast_track"
                        onChange={code => setUltimates(items => items.map((item, i) => i === index ? { ...item, code } : item))} />
                    </FieldLabel>
                    <FieldLabel text="Effect">
                      <NumField value={ability.effect} onChange={v => setUltimates(items => items.map((item, i) => i === index ? { ...item, effect: v } : item))}
                        className="h-8 w-full rounded border border-slate-700 bg-tint-0f0b17 px-2 text-xs text-white" />
                    </FieldLabel>
                    <FieldLabel text="Points / targets">
                      <NumField value={ability.targetCount} onChange={v => setUltimates(items => items.map((item, i) => i === index ? { ...item, targetCount: v } : item))}
                        className="h-8 w-full rounded border border-slate-700 bg-tint-0f0b17 px-2 text-xs text-white" />
                    </FieldLabel>
                    <FieldLabel text="Charge needed">
                      <NumField value={ability.energy} onChange={v => setUltimates(items => items.map((item, i) => i === index ? { ...item, energy: v } : item))}
                        className="h-8 w-full rounded border border-slate-700 bg-tint-0f0b17 px-2 text-xs text-white" />
                    </FieldLabel>
                    <button type="button" onClick={() => setUltimates(items => items.filter((_, i) => i !== index))}
                      aria-label="Remove ultimate ability" className="mb-1 p-1 text-slate-500 hover:text-red-400"><Trash2 className="h-4 w-4" /></button>
                  </div>
                ))}
              </div>
            ) : <p className="text-xs text-slate-500">No ultimate abilities recorded.</p>}
          </section>

          <section className="space-y-3">
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-emerald-300">Passive abilities</h4>
            </div>
            <div>
              <div className="space-y-1.5">
                {(Object.keys(extras).length > 0 || extraDraft) && (
                  <div className="grid gap-2 text-[10px] font-semibold uppercase tracking-wide text-slate-500 sm:grid-cols-[minmax(150px,2fr)_1fr_auto]">
                    <span>Code</span><span>Value</span><span className="w-6" />
                  </div>
                )}
                {Object.entries(extras).map(([code, value], index) => (
                  <div key={index} className="grid gap-2 sm:grid-cols-[minmax(150px,2fr)_1fr_auto]">
                    <input aria-label="Passive ability code" value={code}
                      onChange={e => setExtras(current => {
                        const next = { ...current }
                        delete next[code]
                        next[e.target.value] = value
                        return next
                      })}
                      className="h-8 rounded border border-slate-700 bg-tint-0f0b17 px-2 text-xs text-white" />
                    <NumField ariaLabel="Passive ability value" value={value}
                      onChange={v => setExtras(current => ({ ...current, [code]: shownValue(code, v) }))}
                      className="h-8 rounded border border-slate-700 bg-tint-0f0b17 px-2 text-xs text-white" />
                    <button type="button" onClick={() => setExtras(current => { const next = { ...current }; delete next[code]; return next })}
                      aria-label="Remove passive ability" className="p-1 text-slate-500 hover:text-red-400"><Trash2 className="h-4 w-4" /></button>
                  </div>
                ))}
                {extraDraft && (
                  <div className="grid gap-2 sm:grid-cols-[minmax(150px,2fr)_1fr_auto_auto]">
                    <CodePicker value={extraDraft.code} options={PASSIVE_CODES.filter(o => !Object.prototype.hasOwnProperty.call(extras, o.code))}
                      choose="Choose ability…" placeholder="new code, e.g. lucky_charge"
                      onChange={code => setExtraDraft(draft => draft ? { ...draft, code } : draft)} />
                    <input aria-label="New passive ability value" type="number" value={extraDraft.value}
                      onChange={e => setExtraDraft(draft => draft ? { ...draft, value: e.target.value } : draft)}
                      className="h-8 rounded border border-slate-700 bg-tint-0f0b17 px-2 text-xs text-white" />
                    <button type="button" onClick={saveExtraDraft}
                      disabled={!extraDraft.code.trim() || !extraDraft.value.trim() || !Number.isFinite(Number(extraDraft.value)) || Number(extraDraft.value) === 0 || Object.prototype.hasOwnProperty.call(extras, extraDraft.code.trim())}
                      aria-label="Add passive ability" className="p-1 text-purple-300 hover:text-purple-200 disabled:opacity-40"><Check className="h-4 w-4" /></button>
                    <button type="button" onClick={() => setExtraDraft(null)}
                      aria-label="Cancel new passive ability" className="p-1 text-slate-500 hover:text-white"><X className="h-4 w-4" /></button>
                  </div>
                )}
                <button type="button" onClick={startExtraDraft} disabled={!!extraDraft}
                  className="rounded px-2 py-1 text-xs text-purple-300 hover:bg-purple-500/10 disabled:opacity-40">+ Add ability</button>
              </div>
            </div>
            <BuilderEditor builder={builder} setBuilder={setBuilder} />
          </section>
    </>
  )
}

/** what gets saved: empty ultimates, passives, effects, builds and slots are dropped */
function cleanAbilities({ ultimates, extras, builder }: { ultimates: Ultimate[]; extras: Record<string, number>; builder: BuilderSlot[] }) {
  return {
    ultimates: ultimates.filter(ability => ability.code.trim()),
    builder: builder.map(slot => ({
      ...slot,
      options: slot.options.map(option => ({ ...option, effects: (option.effects ?? []).filter(effect => effect.code.trim()) }))
        .filter(option => option.effects.length).map(option => ({ ...option, code: option.effects[0].code, value: option.effects[0].value })),
    })).filter(slot => slot.options.length),
    extras: Object.fromEntries(Object.entries(nonZeroExtras(extras)).filter(([code]) => code.trim())),
  }
}

/** a pasted link, with https:// added if it was left off; empty → none */
const cleanLink = (v: string) => { const t = v.trim(); return t ? (/^https?:\/\//i.test(t) ? t : `https://${t}`) : null }
const normalizeBuilder = (slots: BuilderSlot[]): BuilderSlot[] => slots.map(slot => ({
  ...slot,
  options: slot.options.map((option, index) => ({
    ...option,
    title: option.effects ? option.title ?? `Build ${index + 1}` : `Build ${index + 1}`,
    effects: (option.effects ? option.effects : builderEffects(option)).map(effect => ({
      ...effect,
      value: effect.levelValues?.find(point => point.level === 1)?.value ?? effect.value,
      type: effect.type ?? (effect.code.startsWith('negative_') ? 'debuff' : 'buff'),
    })),
  })),
}))
const BUILDER_LEVELS = [1, 10, 20, 30, 40, 50]

/** abilities a build can use, by their buff code (a debuff is the same code with negative_ in front) */
/** a code from the list, or "Other" to type a new one (a new hamster with an ability the site doesn't know yet) */
function CodePicker({ value, options, onChange, choose, placeholder }: {
  value: string; options: { code: string; label: string }[]; onChange: (code: string) => void; choose: string; placeholder: string
}) {
  const known = options.some(o => o.code === value)
  const [typing, setTyping] = useState(() => !!value && !known)
  const other = typing || (!!value && !known)
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <select aria-label="Ability code" value={other ? '__other' : value}
        onChange={e => { const v = e.target.value; if (v === '__other') { setTyping(true); onChange('') } else { setTyping(false); onChange(v) } }}
        className="h-8 w-full min-w-0 rounded border border-slate-700 bg-tint-0f0b17 px-2 text-xs text-white">
        <option value="">{choose}</option>
        {options.map(o => <option key={o.code} value={o.code}>{o.label}</option>)}
        <option value="__other">Other (type its code)…</option>
      </select>
      {other && (
        <input aria-label="New ability code" autoFocus value={value} placeholder={placeholder} spellCheck={false}
          onChange={e => onChange(e.target.value.trim().toLowerCase().replace(/\s+/g, '_'))}
          className="h-8 w-full min-w-0 rounded border border-slate-700 bg-tint-0f0b17 px-2 font-mono text-xs text-white" />
      )}
    </div>
  )
}
const codeWords = (code: string) => code.replace(/^ultimate_/, '').replace(/_/g, ' ').replace(/\b([a-z])/g, c => c.toUpperCase())
/** the passive abilities the site knows (buffs and their debuff versions), by name */
const PASSIVE_CODES = Object.keys(BONUS_LABEL)
  .map(code => ({ code, label: `${BONUS_LABEL[code]}${code.startsWith('negative_') ? ' (debuff)' : ''}` }))
  .sort((a, b) => a.label.localeCompare(b.label))
/** the ultimates the site knows, by name (with their code, since several share a name) */
const ULTIMATE_CODES = [...new Set([...Object.keys(ULT_LABEL), 'ultimate_remote_bonus', 'loot_percent', 'loot_conversion', 'rest_relay'])]
  .map(code => ({ code, label: `${(ULT_LABEL[code] ?? BONUS_LABEL[code] ?? codeWords(code)).replace(/\s*\(.*\)$/, '')} · ${code}` }))
  .sort((a, b) => a.label.localeCompare(b.label))

const BUILDER_ABILITIES = [...new Set(Object.keys(BONUS_LABEL).map(code => code.replace(/^negative_/, '')))]
  .sort((a, b) => BONUS_LABEL[a].localeCompare(BONUS_LABEL[b]))
const abilityBase = (code: string) => code.replace(/^negative_/, '')
/** what to type for the abilities measured per hour */
const UNIT_HINT: Record<string, string> = {
  rest_relay: 'type seconds per hour (300 = 5 min)', charge_relay: 'type seconds per hour (300 = 5 min)',
  rlt_walk: 'type RLT per hour', speed_up_walk: 'type speed-ups per 2 hours, as RollerCoin sends it (the site shows it per hour)',
}
const codeFor = (base: string, type: 'buff' | 'debuff') => (type === 'debuff' && base ? `negative_${base}` : base)
const newBuild = (index: number): BuilderOption => ({
  code: '', value: 0, title: `Build ${index + 1}`,
  effects: [{ type: 'buff', code: '', value: 0 }, { type: 'debuff', code: '', value: 0 }],
})
const newAbility = (): BuilderOption => ({
  code: '', value: 0, title: '',
  effects: [{ type: 'buff', code: '', value: 0, levelValues: BUILDER_LEVELS.map(level => ({ level, value: 0 })) }],
})
const typeOfEffect = (effect: BuilderEffect) => effect.type ?? (effect.code.startsWith('negative_') ? 'debuff' : 'buff')

/** a small label above a field */
function FieldLabel({ text, children, className = '' }: { text: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`flex min-w-0 flex-col gap-0.5 ${className}`}>
      <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{text}</span>
      {children}
    </label>
  )
}

/**
 * A number box you can type a minus, a dot or nothing into while typing: the number is only taken once it's
 * a whole number (so "−", "-4" and "0." don't snap back to 0).
 */
function NumField({ value, onChange, className, ariaLabel, placeholder }: {
  value: number; onChange: (v: number, typed: string) => void; className?: string; ariaLabel?: string; placeholder?: string
}) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <input type="text" inputMode="decimal" aria-label={ariaLabel} placeholder={placeholder} value={draft ?? String(value)}
      onChange={e => {
        const t = e.target.value.replace(/[−–]/g, '-')
        setDraft(t)
        if (/^[-+]?(\d+\.?\d*|\.\d+)$/.test(t.trim())) onChange(Number(t), t.trim())
      }}
      onBlur={() => setDraft(null)}
      className={className} />
  )
}

/**
 * A build effect's value, shown and saved the way RollerCoin shows it ("-45" for a buff that shortens Relax Time,
 * "+20" for a debuff that lengthens it, "-8" for a Survive Chance debuff). A typed sign decides whether it's a buff
 * or a debuff (switching it if needed); a bare number keeps it as it is and takes that one's sign.
 */
function EffectValue({ effect, value, onSet, className }: {
  effect: BuilderEffect; value: number; className?: string
  onSet: (value: number, type?: 'buff' | 'debuff') => void
}) {
  const type = typeOfEffect(effect)
  return (
    <NumField ariaLabel="Value" value={+shownValue(effect.code, value, type).toFixed(4)} className={className}
      onChange={(v, typed) => {
        const typedSign = /^[-+]/.test(typed)
        if (!typedSign || v === 0) return onSet(shownValue(effect.code, v, type))
        const now = isGoodBonus(effect.code, v) ? 'buff' : 'debuff'
        onSet(v, now !== type ? now : undefined)
      }} />
  )
}

/**
 * Ability Builder editor. Two kinds of slot:
 * - builds: pick one build, each with its buffs and debuffs (Cuscuz)
 * - abilities: pick one ability, its value set for each level step (Uncl'Azoth)
 */
function BuilderEditor({ builder, setBuilder }: { builder: BuilderSlot[]; setBuilder: Dispatch<SetStateAction<BuilderSlot[]>> }) {
  const onSlot = (si: number, fn: (slot: BuilderSlot) => BuilderSlot) => setBuilder(slots => slots.map((slot, i) => (i === si ? fn(slot) : slot)))
  const onBuild = (si: number, bi: number, fn: (build: BuilderOption) => BuilderOption) =>
    onSlot(si, slot => ({ ...slot, options: slot.options.map((build, j) => (j === bi ? fn(build) : build)) }))
  const onEffect = (si: number, bi: number, ei: number, patch: Partial<BuilderEffect>) =>
    onBuild(si, bi, build => ({ ...build, effects: (build.effects ?? []).map((effect, k) => (k === ei ? { ...effect, ...patch } : effect)) }))
  /** a typed value (signed, as shown), and buff/debuff (with the code) if its sign switched it */
  const setValue = (si: number, bi: number, ei: number, effect: BuilderEffect, patch: (value: number) => Partial<BuilderEffect>) =>
    (value: number, type?: 'buff' | 'debuff') => onEffect(si, bi, ei, { ...patch(value), ...(type ? { type, code: codeFor(abilityBase(effect.code), type) } : {}) })
  const field = 'h-7 rounded border border-slate-700 bg-tint-0f0b17 px-1.5 text-xs text-white focus:outline-none focus:border-purple-500'

  /** the ability dropdown (by name; Other lets a code be typed) */
  const abilityPicker = (si: number, bi: number, ei: number, effect: BuilderEffect, onPicked?: (base: string) => void) => {
    const type = typeOfEffect(effect)
    const base = abilityBase(effect.code)
    const known = BUILDER_ABILITIES.includes(base)
    return (
      <>
        <select aria-label="Ability" value={known ? base : base ? '__other' : ''}
          onChange={e => {
            const pick = e.target.value
            if (pick === '__other') onEffect(si, bi, ei, { code: !known && effect.code ? effect.code : 'custom_ability', title: undefined })
            else { onEffect(si, bi, ei, { code: codeFor(pick, type), title: BONUS_LABEL[pick] }); onPicked?.(pick) }
          }}
          className={`${field} w-full min-w-0`}>
          <option value="">Choose ability…</option>
          {BUILDER_ABILITIES.map(code => <option key={code} value={code}>{BONUS_LABEL[code] ?? code}</option>)}
          <option value="__other">Other (type its code)…</option>
        </select>
        {!known && base && (
          <input aria-label="Ability code" value={effect.code} placeholder="ability code, e.g. remote_power"
            onChange={e => onEffect(si, bi, ei, { code: e.target.value.trim() })}
            className={`${field} mt-1 w-full font-mono`} />
        )}
      </>
    )
  }

  // builds or abilities, for every slot (taken from the first slot; builds until one is set)
  const [builderKind, setBuilderKind] = useState<'builds' | 'abilities'>(() => builder[0]?.kind ?? 'builds')
  useEffect(() => { if (builder[0]?.kind) setBuilderKind(builder[0].kind) }, [builder])
  /** switching a slot's kind keeps its abilities: each effect becomes one pick, or each pick one build */
  const setKind = (si: number, kind: 'builds' | 'abilities') => onSlot(si, slot => {
    if ((slot.kind ?? 'builds') === kind) return slot
    if (kind === 'abilities') {
      // these are always buffs (what RollerCoin lists for each ability, growing with level)
      const options = slot.options.flatMap(builderEffects).filter(effect => effect.code).map(effect => {
        const code = abilityBase(effect.code)
        return {
          code, value: effect.value, title: BONUS_LABEL[code] ?? '',
          effects: [{ ...effect, code, type: 'buff' as const, levelValues: effect.levelValues?.length ? effect.levelValues : BUILDER_LEVELS.map(level => ({ level, value: effect.value })) }],
        }
      })
      return { ...slot, kind, options: options.length ? options : [newAbility(), newAbility()] }
    }
    return { ...slot, kind, options: slot.options.map((option, index) => ({ ...option, title: `Build ${index + 1}` })) }
  })

  return (
    <div>
      <div className="mb-2 flex items-center gap-2">
        <h5 className="inline-flex items-center gap-1 text-xs font-semibold text-sky-300">
          <img src={ABILITY_BUILDER_ICON} alt="" className="h-4 w-4 object-contain" />Ability Builder
        </h5>
        {/* every slot of a hamster works the same way, so this is picked once for all of them */}
        <label className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
          <select aria-label="What players pick" value={builderKind} onChange={e => { const kind = e.target.value as 'builds' | 'abilities'; setBuilderKind(kind); builder.forEach((_, si) => setKind(si, kind)) }}
            className={`${field} normal-case tracking-normal font-normal`}>
            <option value="builds">Create Your Own Build</option>
            <option value="abilities">Choose 3 Passive Abilities</option>
          </select>
        </label>
        <span className="text-[10px] text-slate-500">Type values as RollerCoin shows them (−45, +20).</span>
        <button type="button" onClick={() => setBuilder(slots => [...slots, {
          slot: slots.reduce((max, item) => Math.max(max, item.slot), -1) + 1, kind: builderKind,
          options: builderKind === 'abilities' ? [newAbility(), newAbility()] : [newBuild(0), newBuild(1)],
        }])}
          className="ml-auto rounded px-2 py-1 text-xs text-purple-300 hover:bg-purple-500/10">+ Add slot</button>
      </div>
      {builder.length === 0 ? <p className="text-xs text-slate-500">No Ability Builder slots recorded.</p> : (
        <div className="space-y-2">
          {builder.map((slot, si) => {
            const kind = slot.kind ?? 'builds'
            return (
              <div key={`slot-${si}`} className="rounded-lg border border-slate-800 p-2">
                <div className="mb-2 flex flex-wrap items-end gap-2">
                  <FieldLabel text="Slot name" className="w-56">
                    <input value={slot.title ?? ''} placeholder={`Slot ${slot.slot + 1}`}
                      onChange={e => onSlot(si, item => ({ ...item, title: e.target.value || undefined }))}
                      className={`${field} w-full font-semibold`} />
                  </FieldLabel>
                  <button type="button" onClick={() => onSlot(si, item => ({ ...item, options: [...item.options, kind === 'abilities' ? newAbility() : newBuild(item.options.length)] }))}
                    className="ml-auto rounded px-2 py-1 text-[11px] text-purple-300 hover:bg-purple-500/10">+ Add {kind === 'abilities' ? 'ability' : 'build'}</button>
                  <button type="button" onClick={() => setBuilder(slots => slots.filter((_, i) => i !== si))}
                    className="rounded px-2 py-1 text-[11px] text-red-400 hover:bg-red-500/10">Remove slot</button>
                </div>

                {kind === 'abilities' ? (
                  // one row per ability: its value at each level step
                  <div className="overflow-x-auto">
                    <div className="grid min-w-[560px] items-start gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500"
                      style={{ gridTemplateColumns: `minmax(150px,2fr) repeat(${BUILDER_LEVELS.length}, minmax(54px,1fr)) 24px` }}>
                      <span>Ability</span>
                      {BUILDER_LEVELS.map(level => <span key={level} className="text-right">{level === 1 ? 'Basic' : `Lvl ${level}`}</span>)}
                      <span />
                      {slot.options.map((option, bi) => {
                        const effect = builderEffects(option)[0] ?? { code: '', value: 0, type: 'buff' as const }
                        return (
                          <div key={`ability-${si}-${bi}`} className="contents normal-case tracking-normal font-normal">
                            <div>
                              {abilityPicker(si, bi, 0, effect, pick => onBuild(si, bi, item => ({ ...item, title: BONUS_LABEL[pick] })))}
                              {UNIT_HINT[abilityBase(effect.code)] && <p className="mt-0.5 text-[10px] text-slate-500">{UNIT_HINT[abilityBase(effect.code)]}</p>}
                              {/* Lucky Haul happens by chance: its value is the extra loot % (400 = ×5) */}
                              {effect.code === 'lucky_haul' && (
                                <label className="mt-1 flex items-center gap-1.5 text-[10px] text-slate-400">Chance %
                                  <NumField ariaLabel="Chance %" value={effect.probability ?? 100} className={`${field} w-16 text-right`}
                                    onChange={v => onEffect(si, bi, 0, { probability: Math.min(100, Math.max(0, v)) })} />
                                  <span className="text-slate-500">{bonusText(effect.code, effect.value, effect.probability)}</span>
                                </label>
                              )}
                            </div>
                            {BUILDER_LEVELS.map(level => {
                              const at = effect.levelValues?.find(point => point.level === level)?.value ?? (level === 1 ? effect.value : 0)
                              return (
                                <EffectValue key={level} effect={effect} value={at} className={`${field} w-full text-right`}
                                  onSet={setValue(si, bi, 0, effect, size => {
                                    const levelValues = (effect.levelValues ?? []).filter(point => point.level !== level).concat({ level, value: size }).sort((x, y) => x.level - y.level)
                                    return { levelValues, ...(level === 1 ? { value: size } : {}) }
                                  })} />
                              )
                            })}
                            <button type="button" title="Remove ability" onClick={() => onSlot(si, item => ({ ...item, options: item.options.filter((_, j) => j !== bi) }))}
                              className="h-7 p-1 text-slate-500 hover:text-red-400"><X className="h-3.5 w-3.5" /></button>
                          </div>
                        )
                      })}
                    </div>
                    <p className="mt-1 text-[10px] text-slate-500">Each value holds from its level until the next step. Remote Bonus is the % of the stats sum; Remote Power the miners power multiplier.</p>
                  </div>
                ) : (
                  <div className="grid gap-2 lg:grid-cols-2">
                    {slot.options.map((build, bi) => (
                      <div key={`build-${si}-${bi}`} className="rounded-lg bg-slate-900/60 p-2">
                        <div className="mb-1.5 flex items-end gap-1.5">
                          <FieldLabel text="Build name" className="flex-1">
                            <input value={build.title ?? ''} placeholder={`Build ${bi + 1}`}
                              onChange={e => onBuild(si, bi, item => ({ ...item, title: e.target.value }))}
                              className={`${field} w-full font-semibold`} />
                          </FieldLabel>
                          <button type="button" title="Duplicate build"
                            onClick={() => onSlot(si, item => ({ ...item, options: [...item.options.slice(0, bi + 1), { ...structuredClone(build), title: `Build ${item.options.length + 1}` }, ...item.options.slice(bi + 1)] }))}
                            className="p-1 text-slate-500 hover:text-purple-300"><Copy className="h-3.5 w-3.5" /></button>
                          <button type="button" title="Remove build" onClick={() => onSlot(si, item => ({ ...item, options: item.options.filter((_, j) => j !== bi) }))}
                            className="p-1 text-slate-500 hover:text-red-400"><Trash2 className="h-3.5 w-3.5" /></button>
                        </div>
                        {(build.effects ?? []).length > 0 && (
                          <div className="mb-0.5 grid grid-cols-[56px_minmax(0,1fr)_72px_20px] gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                            <span>Type</span><span>Ability</span><span className="text-right">Value</span><span />
                          </div>
                        )}
                        <div className="space-y-1">
                          {(build.effects ?? []).map((effect, ei) => {
                            const type = typeOfEffect(effect)
                            return (
                              <div key={`effect-${ei}`} className="grid grid-cols-[56px_minmax(0,1fr)_72px_20px] items-start gap-1.5">
                                <button type="button" title="Switch between buff and debuff"
                                  onClick={() => {
                                    const next = type === 'buff' ? 'debuff' : 'buff'
                                    onEffect(si, bi, ei, { type: next, code: codeFor(abilityBase(effect.code), next) })
                                  }}
                                  className={`h-7 rounded text-[10px] font-semibold ${type === 'buff' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-red-500/15 text-red-300'}`}>
                                  {type === 'buff' ? 'Buff' : 'Debuff'}
                                </button>
                                <div className="min-w-0">{abilityPicker(si, bi, ei, effect)}</div>
                                <EffectValue effect={effect} value={effect.value} className={`${field} w-full text-right`}
                                  onSet={setValue(si, bi, ei, effect, size => ({ value: size, levelValues: undefined }))} />
                                <button type="button" title="Remove" onClick={() => onBuild(si, bi, item => ({ ...item, effects: (item.effects ?? []).filter((_, k) => k !== ei) }))}
                                  className="h-7 p-0.5 text-slate-500 hover:text-red-400"><X className="h-3.5 w-3.5" /></button>
                                {effect.code === 'lucky_haul' && (
                                  <label className="col-start-2 col-span-2 flex items-center gap-1.5 text-[10px] text-slate-400">Chance %
                                    <NumField ariaLabel="Chance %" value={effect.probability ?? 100} className={`${field} w-16 text-right`}
                                      onChange={v => onEffect(si, bi, ei, { probability: Math.min(100, Math.max(0, v)) })} />
                                    <span className="text-slate-500">value = extra loot % (400 = ×5)</span>
                                  </label>
                                )}
                                {effect.code && <span className="col-start-2 col-span-2 -mt-0.5 text-[10px] text-slate-500">Shows as: {bonusText(effect.code, effect.value, effect.probability)}{UNIT_HINT[abilityBase(effect.code)] ? ` · ${UNIT_HINT[abilityBase(effect.code)]}` : ''}</span>}
                              </div>
                            )
                          })}
                        </div>
                        <div className="mt-1 flex gap-1">
                          {(['buff', 'debuff'] as const).map(type => (
                            <button key={type} type="button"
                              onClick={() => onBuild(si, bi, item => ({ ...item, effects: [...(item.effects ?? []), { type, code: '', value: 0 }] }))}
                              className={`rounded px-1.5 py-0.5 text-[10px] hover:bg-slate-800 ${type === 'buff' ? 'text-emerald-300' : 'text-red-300'}`}>+ {type === 'buff' ? 'Buff' : 'Debuff'}</button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
const backgroundFolderFrom = (url: string | null, fallback: string | null) =>
  url?.match(/\/pets\/([^/]+)\/background\.png(?:[?#].*)?$/i)?.[1] ?? fallback ?? ''

const EMPTY_HAMSTER_FORM = { name: '', image: '', blog: '', order: '', backgroundFolder: '', setId: '', gen: '', level: '1', health: '', strength: '', luck: '' }

/** add a hamster by hand: name, picture, set, generation, starting level and base stats */
function AddHamster({ sets, hamsters, rank, busy, onAdd, onUpdate }: {
  sets: HamsterDb['sets']; hamsters: HamsterDb['hamsters']; rank: Map<string, number>; busy: boolean
  onAdd: (s: Hamster) => void; onUpdate: (id: string, patch: Partial<Hamster>) => void
}) {
  const [f, setF] = useState(EMPTY_HAMSTER_FORM)
  const [abilitiesOpen, setAbilitiesOpen] = useState(false)
  const [ultimates, setUltimates] = useState<Ultimate[]>([])
  const [extras, setExtras] = useState<Record<string, number>>({})
  const [builder, setBuilder] = useState<BuilderSlot[]>([])
  const abilityCount = ultimates.length + Object.keys(extras).length + builder.reduce((count, slot) => count + slot.options.length, 0)
  const resetAbilities = (from?: Hamster) => {
    setUltimates(from?.ultimates ?? [])
    setExtras(nonZeroExtras(from?.extras ?? {}))
    setBuilder(normalizeBuilder(from?.builder ?? []))
  }
  const set = (k: keyof typeof EMPTY_HAMSTER_FORM) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { setF(x => ({ ...x, [k]: e.target.value })); if (k === 'name' || k === 'image' || k === 'backgroundFolder') setBgOk(null) }
  // RollerCoin keeps each hamster in a folder named after it ("The Dracula" → the_dracula): the background
  // is always <folder>/background.png, and the folder lets a later paste match this hamster
  const nameSlug = f.name.trim() ? f.name.trim().toLowerCase().replace(/['’.!&]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') : null
  const slug = f.image.match(/\/pets\/([^/]+)\//)?.[1] ?? nameSlug
  const backgroundFolder = f.backgroundFolder.trim() || slug
  const background = backgroundFolder ? `https://static.rollercoin.com/static/img/pets/${backgroundFolder}/background.png` : null
  const [bgOk, setBgOk] = useState<boolean | null>(null)
  const hasStats = STATS.every(k => f[k].trim() !== '')
  // the same hamster again (same folder or same name) updates the one in the list instead of adding a copy
  const existing = useMemo(() => {
    // by the typed name only (not the picture link, which the form fills in itself)
    const nm = f.name.trim().toLowerCase()
    if (!nm) return null
    return Object.values(hamsters).find(sp => sp.name.trim().toLowerCase() === nm || (nameSlug && (sp.slug === nameSlug || sp.id === `slug:${nameSlug}`))) ?? null
  }, [hamsters, nameSlug, f.name])
  // when the name finds a hamster already in the list, fill the form with what's known about it (once per hamster);
  // if the name then stops matching, the filled-in values are cleared again so they don't end up on a new one
  const filledFor = useRef<string | null>(null)
  useEffect(() => {
    const id = existing?.id ?? null
    if (id === filledFor.current) return
    const wasFilled = filledFor.current !== null
    filledFor.current = id
    if (existing) {
      const showBase = existing.base != null
      setF(x => ({
        ...x,
        image: existing.image ?? '', blog: existing.blog ?? '', order: String(rank.get(existing.id) ?? ''), setId: existing.setId ?? '',
        backgroundFolder: backgroundFolderFrom(existing.background, existing.slug ?? null),
        gen: existing.genManual && existing.gen ? String(existing.gen) : '',
        level: String(existing.baseLevel ?? 1),
        ...Object.fromEntries(STATS.map(k => [k, showBase ? String(existing.base![k]) : ''])),
      }))
      resetAbilities(existing)
    } else if (wasFilled) {
      setF(x => ({ ...EMPTY_HAMSTER_FORM, name: x.name }))
      resetAbilities()
    }
  }, [existing])
  const add = () => {
    const name = f.name.trim()
    if (!name) return
    if (existing) {
      // the form was filled with what's known, so it's saved as shown; abilities, skins… from a paste stay
      const patch: Partial<Hamster> = { name: name.toLowerCase() === existing.name.trim().toLowerCase() ? existing.name : name }
      if (f.image.trim()) patch.image = f.image.trim()   // an emptied picture keeps the one it has
      patch.blog = cleanLink(f.blog)
      if (f.order.trim() && Number(f.order) >= 1) patch.order = Math.round(Number(f.order))
      patch.setId = f.setId || null
      if (f.gen) { patch.gen = Number(f.gen) as 1 | 2 | 3; patch.genManual = true }
      else if (existing.genManual) { patch.gen = autoGen(existing); patch.genManual = false }
      if (hasStats) {
        patch.base = Object.fromEntries(STATS.map(k => [k, Number(f[k]) || 0])) as Stats
        patch.baseLevel = Number(f.level) || 1; patch.baseManual = true
      }
      if (bgOk && background) patch.background = background
      if (!existing.slug && slug) patch.slug = slug
      Object.assign(patch, cleanAbilities({ ultimates, extras, builder }))
      if (!f.gen) patch.gen = autoGen({ ultimates: patch.ultimates ?? [], builder: patch.builder ?? [] })
      onUpdate(existing.id, patch)
      filledFor.current = null; setF(EMPTY_HAMSTER_FORM); setBgOk(null); resetAbilities(); setAbilitiesOpen(false)
      return
    }
    const id = slug ? `slug:${slug}` : `manual:${Date.now()}`
    const abilities = cleanAbilities({ ultimates, extras, builder })
    const hasAbilities = abilities.ultimates.length > 0 || abilities.builder.length > 0
    onAdd({
      id, slug, name, image: f.image.trim() || null, blog: cleanLink(f.blog), setId: f.setId || null,
      ...(f.order.trim() && Number(f.order) >= 1 ? { order: Math.round(Number(f.order)) } : {}),
      gen: f.gen ? Number(f.gen) as 1 | 2 | 3 : hasAbilities ? autoGen(abilities) : null, genManual: !!f.gen,
      base: hasStats ? (Object.fromEntries(STATS.map(k => [k, Number(f[k]) || 0])) as Stats) : null,
      baseLevel: Number(f.level) || 1, baseManual: hasStats,
      extras: abilities.extras, lootItems: [], ultimates: abilities.ultimates, builder: abilities.builder,
      background: bgOk === false ? null : background, skins: [],
    })
    setF(EMPTY_HAMSTER_FORM); setBgOk(null); resetAbilities(); setAbilitiesOpen(false)
  }
  const inp = 'h-9 rounded-lg border border-slate-700 bg-tint-0f0b17 px-2.5 text-sm text-white focus:border-purple-500 focus:outline-none placeholder:text-slate-600'
  const lab = 'flex flex-col gap-1 text-[11px] text-slate-400'
  return (
    <Card>
      <div className="mb-3 flex items-center gap-2">
        <Plus className="h-5 w-5 text-purple-400" />
        <h3 className="font-display font-semibold text-white">Add a hamster</h3>
        <span className="text-xs text-slate-500">for one no paste has shown yet</span>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className={lab}>Name<input value={f.name} onChange={set('name')} placeholder="Birthday Bob" className={`${inp} w-44`} /></label>
        <label className={`${lab} min-w-[220px] flex-1`}>
          <span>Picture link</span>
          <input value={f.image} onChange={set('image')} placeholder="https://static.rollercoin.com/static/img/pets/…/idle.png" className={inp} />
        </label>
        <label className={`${lab} min-w-[200px] flex-1`}>
          <span>Blog link</span>
          <input value={f.blog} onChange={set('blog')} placeholder="https://blog.rollercoin.com/…" className={inp} />
        </label>
        <label className={lab}>
          <span>Order</span>
          <input type="text" inputMode="numeric" value={f.order} onChange={e => setF(x => ({ ...x, order: e.target.value.replace(/[^\d]/g, '') }))} placeholder="newest" className={`${inp} w-28`} />
        </label>
        <label className={`${lab} min-w-[180px] flex-1`}>
          Background folder
          <input value={f.backgroundFolder} onChange={set('backgroundFolder')} placeholder={slug ?? 'same as hamster name'} className={inp} />
        </label>
        {f.image && <img src={rcImg(f.image)} alt="" className="h-9 w-9 object-contain" onError={e => { e.currentTarget.style.visibility = 'hidden' }} onLoad={e => { e.currentTarget.style.visibility = 'visible' }} />}
        <label className={lab}>Set
          <select value={f.setId} onChange={set('setId')} className={`${inp} w-40`}>
            <option value="">No set</option>
            {sets.map(st => <option key={st.id} value={st.id}>{st.name}</option>)}
          </select>
        </label>
        <label className={lab}>Gen
          <select value={f.gen} onChange={set('gen')} className={`${inp} w-16`}><option value="">–</option>{[1, 2, 3].map(g => <option key={g} value={g}>{g}</option>)}</select>
        </label>
        <label className={lab}>Starts at lvl<input value={f.level} onChange={set('level')} inputMode="numeric" className={`${inp} w-20 text-center`} /></label>
        {STATS.map(k => (
          <label key={k} className={lab}><span className="capitalize">{k}</span><input value={f[k]} onChange={set(k)} inputMode="numeric" placeholder="?" className={`${inp} w-16 text-center`} /></label>
        ))}
        <Button onClick={add} loading={busy} disabled={!f.name.trim()} icon={existing ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}>{existing ? 'Update hamster' : 'Add hamster'}</Button>
      </div>
      {existing && (
        <p className="mt-2 text-[11px] text-sky-300">
          {existing.name} is already in the list: its details are filled in below. Change what you need and press Update hamster.
        </p>
      )}
      {background && (
        <div className="mt-3 flex items-center gap-3 text-[11px] text-slate-400">
          <img key={background} src={rcImg(background)} alt="" className={`h-16 w-16 rounded-lg object-cover [image-rendering:pixelated] ${bgOk ? '' : 'hidden'}`}
            onLoad={() => setBgOk(true)} onError={() => setBgOk(false)} />
          <span>
            Background: <code className="text-slate-300">{backgroundFolder}/background.png</code>
            {bgOk === true && <span className="text-emerald-400"> · found</span>}
            {bgOk === false && <span className="text-amber-300"> · not found: check the background folder</span>}
          </span>
        </div>
      )}
      <div className="mt-3 border-t border-slate-800 pt-3">
        <button type="button" onClick={() => setAbilitiesOpen(open => !open)}
          className="rounded px-2 py-1 text-xs text-purple-300 hover:bg-purple-500/10">
          {abilitiesOpen ? 'Hide abilities' : `Abilities ${abilityCount}`}
        </button>
        {abilitiesOpen && (
          <div className="mt-2 space-y-4 rounded-lg bg-tint-100d18 p-3">
            <AbilitiesEditor ultimates={ultimates} setUltimates={setUltimates} extras={extras} setExtras={setExtras} builder={builder} setBuilder={setBuilder} />
            <p className="text-[10px] text-slate-500">Saved with {existing ? 'Update hamster' : 'Add hamster'}. Gen is worked out from the abilities unless you pick one.</p>
          </div>
        )}
      </div>
    </Card>
  )
}

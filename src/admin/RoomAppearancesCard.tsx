import { useEffect, useMemo, useState, useRef } from 'react'
import { CheckCircle, AlertTriangle, Image as ImageIcon } from 'lucide-react'
import { Card } from '../components/ui/Card'
import { adminMutate } from '../lib/adminApi'
import { supabase } from '../lib/supabase'
import { LOCAL_ADMIN, localRows, localUpsert } from '../lib/localAdmin'
import { parseAppearanceOffers, appearancePreview, roomTileUrl, APPEARANCES_ID, APPEARANCE_FOLDERS, type RoomAppearance } from '../lib/roomAppearances'

/**
 * Admin → Racks: room backgrounds. Paste RollerCoin's market offers for Appearances; players can then
 * pick any of these looks in the Room Simulator. A look needs its sprite folder ("room15_done"), which
 * isn't in the response: known ones are filled in, type it for a new one.
 */
export function RoomAppearancesCard() {
  const [text, setText] = useState('')
  const [saved, setSaved] = useState<{ appearances: RoomAppearance[]; savedAt?: string } | null>(null)
  const [folders, setFolders] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // saving merges the paste into what's saved, so nothing is saved until that has loaded
  const loaded = useRef(false)
  const load = async () => {
    if (LOCAL_ADMIN) { setSaved(localRows<any>('event_data').find(r => r.id === APPEARANCES_ID)?.data ?? null); loaded.current = true; return }
    const { data, error } = await supabase.from('event_data').select('data').eq('id', APPEARANCES_ID).maybeSingle()
    if (error) { loaded.current = false; return }
    setSaved((data?.data as any) ?? null)
    loaded.current = true
  }
  useEffect(() => { load() }, [])

  const parsed = useMemo((): { ok: RoomAppearance[] } | { err: string } | null => {
    if (!text.trim()) return null
    try { return { ok: parseAppearanceOffers(text) } } catch (e: any) { return { err: String(e.message) } }
  }, [text])
  // a paste adds to the saved looks and updates them; looks it doesn't include are kept
  const list: RoomAppearance[] = parsed && 'ok' in parsed
    ? [...parsed.ok, ...(saved?.appearances ?? []).filter(a => !parsed.ok.some(n => n.id === a.id))]
    : saved?.appearances ?? []
  const savedFolder = (id: string) => saved?.appearances.find(a => a.id === id)?.folder ?? null
  const folderOf = (a: RoomAppearance) => folders[a.id] ?? a.folder ?? savedFolder(a.id) ?? APPEARANCE_FOLDERS[a.id] ?? ''

  const save = async () => {
    if (!list.length) return
    if (!loaded.current) { setError("The saved data hasn't loaded yet (or failed to load): reload the page, then try again. Saving now could replace what's saved with only this paste."); return }
    setBusy(true); setError(null); setDone(null)
    const appearances = list.map(a => ({ ...a, folder: folderOf(a).trim() || null }))
    const row = { id: APPEARANCES_ID, type: 'room_appearances', name: 'Room appearances', start_date: null, end_date: null,
      data: { appearances, savedAt: new Date().toISOString() }, updated_at: new Date().toISOString() }
    try {
      if (LOCAL_ADMIN) localUpsert('event_data', row, 'id')
      else await adminMutate('upsert', 'event_data', row, { onConflict: 'id' })
      setDone(`Saved ${appearances.length} room looks${appearances.some(a => !a.folder) ? ' (some without a picture folder)' : ''}.`)
      setText(''); setFolders({}); load()
    } catch (e: any) { setError(e.message ?? 'Could not save') } finally { setBusy(false) }
  }

  return (
    <Card className="mb-6 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <ImageIcon className="h-5 w-5 text-purple-400" />
        <h3 className="font-display font-semibold text-white">Room backgrounds</h3>
        <span className="text-xs text-slate-500">{saved?.savedAt ? `Saved ${new Date(saved.savedAt).toLocaleString()} · ${saved.appearances.length} looks` : 'Using the built-in looks'}</span>
      </div>
      <p className="text-xs text-slate-400">
        <b>Marketplace → Appearances</b>: <code>offers</code>
      </p>
      <textarea value={text} onChange={e => { setText(e.target.value); setDone(null); setError(null) }} placeholder='{"success":true,"data":{"offers":[…]}}' spellCheck={false}
        className="w-full h-24 bg-tint-0f0b17 border border-slate-700 rounded-xl text-xs font-mono text-slate-200 p-3 focus:outline-none focus:border-purple-500 resize-y placeholder:text-slate-600" />

      {list.length > 0 && (
        <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
          {list.map(a => {
            const folder = folderOf(a)
            return (
              <div key={a.id} className="rounded-lg border border-slate-800 bg-black/20 p-2 space-y-1.5">
                <div className="flex items-center gap-2">
                  <img src={folder ? roomTileUrl(folder, 2, 5) : appearancePreview(a.id)} alt="" className="h-10 w-12 shrink-0 rounded object-cover [image-rendering:pixelated]" onError={e => { e.currentTarget.src = appearancePreview(a.id) }} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white" title={a.name}>{a.name}</p>
                    <p className="text-[11px] text-slate-400">{a.price != null ? `${a.price} RLT` : '—'}{a.outOfStock ? ' · out of stock' : ''}{a.notForSale ? ' · not for sale' : ''}</p>
                  </div>
                </div>
                <label className="flex items-center gap-1.5 text-[11px] text-slate-400">
                  Folder
                  <input value={folder} onChange={e => setFolders(f => ({ ...f, [a.id]: e.target.value }))} placeholder="room16_done"
                    className={`h-7 min-w-0 flex-1 rounded-md border bg-tint-0f0b17 px-2 font-mono text-xs text-white focus:outline-none focus:border-purple-500 ${folder ? 'border-slate-700' : 'border-amber-500/60'}`} />
                </label>
              </div>
            )
          })}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={save} disabled={!list.length || busy || !(parsed && 'ok' in parsed) && !Object.keys(folders).length}
          className="h-9 rounded-lg bg-purple-600 px-4 text-sm font-semibold text-white hover:bg-purple-500 disabled:opacity-40">
          {busy ? 'Saving…' : 'Save room looks'}
        </button>
        {parsed && 'ok' in parsed && <span className="text-xs text-slate-300">{parsed.ok.length} looks found</span>}
        {parsed && 'err' in parsed && <span className="text-xs text-amber-300 flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" />{parsed.err}</span>}
        {done && <span className="text-xs text-green-400 flex items-center gap-1"><CheckCircle className="h-3.5 w-3.5" />{done}</span>}
        {error && <span className="text-xs text-red-400 flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" />{error}</span>}
      </div>
    </Card>
  )
}

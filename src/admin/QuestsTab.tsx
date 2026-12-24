import { useEffect, useMemo, useState } from 'react'
import { Sparkles, CheckCircle, AlertTriangle, Info } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { adminMutate } from '../lib/adminApi'
import { supabase } from '../lib/supabase'
import { serverNow } from '../lib/serverTime'
import { Card } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { parseBonusQuest, rewardText, questTitle, type BonusQuest } from '../lib/rcQuests'
import { LOCAL_ADMIN, localRows, localUpsert } from '../lib/localAdmin'
import { RcFetchButton } from '../components/RcFetchButton'

/** Admin: paste today's daily quests; the hidden bonus quest shows on everyone's desktop. */
export function QuestsTab() {
  const { user } = useAuth()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [current, setCurrent] = useState<{ end_date: string; bonus: BonusQuest } | null>(null)

  const loadCurrent = async () => {
    if (LOCAL_ADMIN) {
      setCurrent(localRows<any>('daily_bonus_quests').sort((a, b) => b.end_date.localeCompare(a.end_date))[0] ?? null)
      return
    }
    const { data } = await supabase.from('daily_bonus_quests').select('end_date, bonus').order('end_date', { ascending: false }).limit(1).maybeSingle()
    setCurrent((data as any) ?? null)
  }
  useEffect(() => { loadCurrent() }, [])

  const parsed = useMemo(() => {
    if (!text.trim()) return null
    try { return { ok: parseBonusQuest(text) } } catch (e: any) { return { err: e.message as string } }
  }, [text])

  const save = async () => {
    if (!parsed || !('ok' in parsed) || !parsed.ok) return
    setBusy(true); setError(null); setDone(null)
    try {
      const row = { end_date: parsed.ok.endDate, bonus: parsed.ok.bonus, updated_at: new Date().toISOString() }
      if (LOCAL_ADMIN) localUpsert('daily_bonus_quests', row, 'end_date')
      else await adminMutate('upsert', 'daily_bonus_quests', row, { onConflict: 'end_date' })
      if (!LOCAL_ADMIN) adminMutate('insert', 'change_history', {
        table_name: 'daily_bonus_quests', action: 'update', record_id: parsed.ok.endDate, record_name: parsed.ok.bonus.title, changed_by: user?.email,
      }).catch(err => console.error('Error logging to change_history:', err))
      setDone('Saved. It now shows on the desktop until the daily reset.')
      setText('')
      loadCurrent()
    } catch (e: any) {
      setError(e.message ?? 'Could not save')
    } finally {
      setBusy(false)
    }
  }

  const preview = parsed && 'ok' in parsed ? parsed.ok : null
  return (
    <div className="space-y-6">
      <Card>
        <div className="flex items-center gap-2 mb-1">
          <Sparkles className="h-5 w-5 text-purple-400" />
          <h3 className="font-display font-semibold text-white">Daily bonus quest</h3>
        </div>
        <p className="text-xs text-slate-400 mb-3 flex items-start gap-1.5">
          <Info className="h-3.5 w-3.5 mt-0.5 shrink-0 text-purple-400" />
          <span><code>quests/tasks?type=daily</code> · collected automatically every day from 8 AM (UTC+8), retrying every 5 minutes until 9 AM if RollerCoin is late</span>
        </p>
        <RcFetchButton className="mb-2" paths={['/api/quests/tasks?type=daily']} onLoaded={([t]) => { setText(t); setDone(null); setError(null) }} />
        <textarea
          value={text} onChange={e => { setText(e.target.value); setDone(null); setError(null) }}
          placeholder='{"success":true,"data":{"available":true,"tasks":[...],"end_date":"..."}}' spellCheck={false}
          className="w-full h-28 bg-tint-0f0b17 border border-slate-700 rounded-xl text-xs font-mono text-slate-200 p-3 focus:outline-none focus:border-purple-500 resize-y placeholder:text-slate-600"
        />
        {preview && (
          <div className="mt-3 rounded-xl border border-purple-500/30 bg-purple-500/5 p-3 text-sm">
            <p className="text-white font-semibold">{preview.bonus.title}</p>
            <p className="text-xs text-slate-400 mt-0.5">
              {preview.bonus.rewards.map(rewardText).join(' + ')} · resets {new Date(preview.endDate).toLocaleString()}
              {preview.bonus.unlock_after ? ` · unlocks after ${preview.bonus.unlock_after} quests` : ''}
            </p>
          </div>
        )}
        <div className="mt-3 flex items-center gap-3 flex-wrap">
          <Button onClick={save} loading={busy} disabled={!preview}>Save bonus quest</Button>
          {parsed && 'err' in parsed && <span className="text-xs text-amber-300 flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" />{parsed.err}</span>}
          {done && <span className="text-xs text-green-400 flex items-center gap-1"><CheckCircle className="h-3.5 w-3.5" />{done}</span>}
          {error && <span className="text-xs text-red-400 flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" />{error}</span>}
        </div>
      </Card>

      <Card>
        <h3 className="font-display font-semibold text-white mb-2">Showing now</h3>
        {current && new Date(current.end_date).getTime() > serverNow() ? (
          <p className="text-sm text-slate-300">
            <b className="text-white">{questTitle(current.bonus)}</b> · {current.bonus.rewards.map(rewardText).join(' + ')} · until {new Date(current.end_date).toLocaleString()}
          </p>
        ) : (
          <p className="text-sm text-slate-400">Nothing for today yet{current ? ` (last one ended ${new Date(current.end_date).toLocaleString()})` : ''}.</p>
        )}
      </Card>
    </div>
  )
}

import { useCallback, useEffect, useRef, useState } from 'react'
import { serverNow, syncServerTime } from '../lib/serverTime'
import { Sparkles, X, Pin, PinOff } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { rewardText, rewardParts, questTitle, type BonusQuest, type QuestReward } from '../lib/rcQuests'
import { LOCAL_ADMIN, localRows } from '../lib/localAdmin'
import { useWidgetDrag, cardAt, iconAt } from './useWidgetDrag'
import { usePopupPlace } from './usePopupPlace'
import { useIconSize, cardPx, useShowIcons } from './prefs'
import { useWidgetOpen } from './widgets'

// icon: src/assets/desktop-icons/bonus_quest.png (or .webp/.svg/.gif); falls back to a drawn icon
const questIcon = Object.values(import.meta.glob('../assets/desktop-icons/bonus_quest.{png,webp,svg,gif}', { eager: true, import: 'default' }))[0] as string | undefined

// reward icons: src/assets/rewards/<name>, named after the coin (rlt, rst, twt), the reward type
// (season_xp, power, battery, speed_up_item) or an item's id; coins also fall back to assets/coins
const byName = (files: Record<string, string>) => Object.fromEntries(Object.entries(files).map(([path, url]) => [path.split('/').pop()!.replace(/\.\w+$/, '').toLowerCase(), url]))
const REWARD_ICONS = byName(import.meta.glob('../assets/rewards/*.{png,webp,svg,gif}', { eager: true, import: 'default' }) as Record<string, string>)
const COIN_ICONS = byName(import.meta.glob('../assets/coins/*.{png,webp,svg,gif}', { eager: true, import: 'default' }) as Record<string, string>)
function rewardIcon(r: QuestReward): string | undefined {
  if (r.type === 'money') { const c = rewardParts(r).name.toLowerCase(); return REWARD_ICONS[c] ?? COIN_ICONS[c] }
  return REWARD_ICONS[r.type.toLowerCase()] ?? (r.item_id ? REWARD_ICONS[r.item_id.toLowerCase()] : undefined)
}

const LS_PINNED = 'rollertoolkit_bonus_quest_pinned'

const left = (ms: number) => {
  const m = Math.max(0, Math.floor(ms / 60000))
  const h = Math.floor(m / 60)
  return h ? `${h}h ${m % 60}m` : `${m}m`
}
const CARD_W = 256, CARD_H = 130

/**
 * Desktop widget: today's hidden bonus quest (same for every player), until the daily reset.
 * Like the Goal: an icon you can drag; click it for the quest card, or pin the card to keep it on
 * the desktop. Closing or unpinning only turns it back into the icon, so it can't get lost.
 */
/** `inline`: a plain card in the page (the phone home screen), not a widget on the desktop */
export function BonusQuestWidget({ inline = false }: { inline?: boolean } = {}) {
  const [quest, setQuest] = useState<{ end_date: string; bonus: BonusQuest } | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [now, setNow] = useState(serverNow())
  const [open, setOpen] = useState(false)
  const { icon: ICON, btnW: BTN_W, btnH: BTN_H, label: LABEL, half } = useIconSize()
  // pinned on the desktop: about 330 × 76 px, in whole fine (half) cells, snapped to the grid
  const CARD_PX = cardPx(half, 330 - half.w, 76)   // one fine cell narrower than ~330
  const showIcons = useShowIcons()
  const [flash, setFlash] = useState(false)
  const flashCard = () => { setFlash(true); setTimeout(() => setFlash(false), 1200) }
  // pinned by default, so the quest shows on the desktop the way it always has
  const [pinned, setPinnedState] = useState(() => { try { return localStorage.getItem(LS_PINNED) !== '0' } catch { return true } })
  const setPinned = (v: boolean) => {
    // the card takes the icon's place (its top-right corner on the right half of the screen, else top-left), and back
    if (v) card.moveTo(cardAt(icon.pos, BTN_W, CARD_PX.width))
    else icon.moveTo(iconAt(card.pos, CARD_PX.width, BTN_W))
    setPinnedState(v); setOpen(false)
    try { localStorage.setItem(LS_PINNED, v ? '1' : '0') } catch { /* ignore */ }
  }
  const cardRef = useRef<HTMLDivElement | null>(null)
  /** a card with a fixed size (the phone home screen, or pinned on the desktop): a little tighter */
  const fit = inline || pinned
  /** pinned on the desktop with small icons the card is shorter: tighter still (the reset time on one line) */
  const tight = !inline && pinned && CARD_PX.height < 88

  // icon top right; the pinned card where the old fixed card was
  const icon = useWidgetDrag('rollertoolkit_bonus_quest_pos', { w: BTN_W, h: BTN_H }, () => ({ x: window.innerWidth - 16 - BTN_W, y: 16 }), () => setOpen(o => !o), { id: 'bonus_quest:icon', active: !inline && !pinned })
  const card = useWidgetDrag('rollertoolkit_bonus_quest_card_pos', { w: CARD_PX.width, h: CARD_PX.height }, () => ({ x: window.innerWidth - 16 - CARD_PX.width, y: 16 }), undefined, { id: 'bonus_quest:card', active: !inline && pinned })
  // a steady ref (a new one each render would measure the card again on every render)
  const cardElRef = useCallback((el: HTMLDivElement | null) => { cardRef.current = el; card.measure(el) }, [card.measure]) // eslint-disable-line react-hooks/exhaustive-deps
  useWidgetOpen('bonus_quest', () => { if (pinned) flashCard(); else setOpen(true) })
  const popupStyle = usePopupPlace(open && !pinned, { x: icon.pos.x, y: icon.pos.y, w: BTN_W, h: BTN_H }, CARD_W, cardRef)

  useEffect(() => {
    let alive = true
    syncServerTime().then(() => alive && setNow(serverNow()))
    const t = setInterval(() => setNow(serverNow()), 30_000)
    if (LOCAL_ADMIN) {
      const pick = () => {
        setQuest(localRows<any>('daily_bonus_quests').filter(q => new Date(q.end_date).getTime() > serverNow())
          .sort((a, b) => a.end_date.localeCompare(b.end_date))[0] ?? null)
        setLoaded(true)
      }
      pick()
      window.addEventListener('rt-local-db', pick)
      return () => { alive = false; clearInterval(t); window.removeEventListener('rt-local-db', pick) }
    }
    supabase.from('daily_bonus_quests').select('end_date, bonus')
      .gt('end_date', new Date().toISOString()).order('end_date', { ascending: true }).limit(1).maybeSingle()
      .then(({ data }) => { if (alive) { setQuest((data as any) ?? null); setLoaded(true) } }, () => { if (alive) setLoaded(true) })
    return () => { alive = false; clearInterval(t) }
  }, [])

  // close the popup card on Escape / click away (a pinned card stays)
  useEffect(() => {
    if (!open || pinned) return
    const onDown = (e: PointerEvent) => { if (!cardRef.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest('[data-quest-icon]')) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('pointerdown', onDown); window.removeEventListener('keydown', onKey) }
  }, [open, pinned])

  if (!loaded) return null
  const ends = quest ? new Date(quest.end_date).getTime() : 0
  const live = quest && ends > now ? quest : null

  const header = (
    <div className={`flex items-center gap-2 ${tight ? 'mb-0.5' : fit ? 'mb-1' : 'mb-1.5'}`}>
      {questIcon ? <img src={questIcon} alt="" className="h-4 w-4 object-contain" /> : <Sparkles className="h-4 w-4 text-fuchsia-300" />}
      <p className="text-xs font-semibold uppercase tracking-wider text-fuchsia-200">Bonus Quest</p>
      {!inline && <button type="button" data-no-drag onClick={() => setPinned(!pinned)} title={pinned ? 'Unpin (back to an icon)' : 'Pin to the desktop'}
        className="ml-auto p-0.5 rounded text-slate-400 hover:text-white">
        {pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
      </button>}
      {!pinned && !inline && (
        <button type="button" data-no-drag onClick={() => setOpen(false)} title="Close" className="p-0.5 rounded text-slate-400 hover:text-white">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
  const body = live ? (
    <>
      <p className={`text-sm font-semibold text-white ${fit ? 'truncate' : ''} ${tight ? 'leading-tight' : 'leading-snug'}`} title={questTitle(live.bonus)}>{questTitle(live.bonus)}</p>
      <div className={`flex items-center gap-2 ${tight ? 'mt-1' : fit ? 'mt-1.5' : 'mt-2 flex-wrap'}`}>
        {live.bonus.rewards.map((r, i) => {
          const src = rewardIcon(r)
          return src ? (
            <span key={i} title={rewardText(r)} className={`inline-flex items-center gap-1.5 text-sm font-semibold px-2 rounded-lg bg-white/10 text-white ${fit ? 'py-0.5' : 'py-1'}`}>
              <img src={src} alt={rewardParts(r).name} className={`object-contain ${fit ? 'h-5 w-5' : 'h-6 w-6'}`} />{rewardParts(r).amount}
            </span>
          ) : <span key={i} className="text-sm px-2 py-1 rounded-lg bg-white/10 text-slate-100">{rewardText(r)}</span>
        })}
        {/* the short card (small icons): on one line, so this row is no taller than the rewards */}
        <span className={`ml-auto flex items-end text-[11px] leading-tight text-slate-400 whitespace-nowrap ${tight ? 'gap-1' : 'flex-col'}`} title="Until the daily reset"><span>Resets in</span><span className="text-slate-200 font-semibold">{left(ends - now)}</span></span>
      </div>
    </>
  ) : <p className="text-sm text-slate-400">Today's bonus quest isn't posted yet. Check back later.</p>
  const cardCls = 'rounded-2xl border border-fuchsia-400/40 bg-tint-1b1033/90 backdrop-blur-md p-3 shadow-[0_8px_30px_rgba(0,0,0,0.45)] select-text'

  // the phone home screen: the card fills its grid cells; data-measure is its natural height (how many rows it needs)
  // the phone home screen: the card fills its 2 grid rows exactly (a little tighter than on the desktop)
  if (inline) return <div className={`${cardCls} h-full overflow-hidden !py-2.5`}>{header}{body}</div>

  if (pinned) {
    return (
      <div ref={cardElRef} data-desktop-widget {...card.handlers} style={{ left: card.pos.x, top: card.pos.y, ...CARD_PX }}
        className={`absolute z-10 flex flex-col justify-center touch-none cursor-grab active:cursor-grabbing overflow-hidden ${tight ? '!py-2' : '!py-2.5'} ${cardCls} ${flash ? 'ring-2 ring-fuchsia-300 animate-pulse' : ''}`}>
        {header}
        <div data-no-drag className="cursor-auto">{body}</div>
      </div>
    )
  }

  return (
    <>
      <button
        type="button" ref={icon.measure} data-desktop-widget data-quest-icon {...icon.handlers}
        title="Bonus quest (drag to move)" aria-label="Bonus quest"
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(o => !o) } }}
        style={{ left: icon.pos.x, top: icon.pos.y, width: BTN_W }}
        className={`absolute z-10 ${showIcons ? '' : 'invisible pointer-events-none'} flex flex-col items-center gap-1 rounded-lg px-1 pt-1.5 pb-1 touch-none select-none cursor-grab active:cursor-grabbing hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-300 transition-colors`}
      >
        {questIcon
          ? <img src={questIcon} alt="" draggable={false} style={{ width: ICON, height: ICON }} className="object-contain drop-shadow-[0_3px_6px_rgba(0,0,0,0.5)]" />
          : <span style={{ width: ICON, height: ICON }} className="flex items-center justify-center rounded-2xl bg-gradient-to-br from-fuchsia-500 to-purple-700 shadow-[0_3px_6px_rgba(0,0,0,0.5)]"><Sparkles className="h-8 w-8 text-white" /></span>}
        <span style={{ fontSize: LABEL }} className="leading-tight font-semibold text-white text-center [text-shadow:0_1px_2px_rgba(0,0,0,0.9),0_0_6px_rgba(0,0,0,0.6)]">
          Bonus quest
        </span>
      </button>
      {open && (
        <div ref={cardRef} data-desktop-widget style={popupStyle} className={`absolute z-[15] ${cardCls}`}>
          {header}
          {body}
        </div>
      )}
    </>
  )
}

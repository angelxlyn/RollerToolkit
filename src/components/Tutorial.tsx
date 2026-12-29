import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { BookOpen, ChevronLeft, ChevronRight, CircleHelp, Monitor, Smartphone, X } from 'lucide-react'
import { APP_BY_ID, type AppId } from '../apps/registry'
import { GUIDES, PhoneCtx } from './tutorials'

/**
 * Each app's guide: the ? button in the app's title bar (desktop window, phone header) opens it. Its topics are
 * tabs ("Getting started", "Inventory" …); a topic is shown one step at a time, like a carousel.
 *
 * Screenshots: save them as src/assets/tutorials/<topic's shots name>-<step number>.webp (or .png / .jpg),
 * e.g. room-1.webp. A step without one shows its number instead on the site; on the local dev site it shows what
 * to capture and the file name to use. A phone version goes beside it with "-phone" added (room-1-phone.webp);
 * without one, the computer picture is used for phones too.
 */
const SHOTS = Object.fromEntries(
  Object.entries(import.meta.glob('../assets/tutorials/*.{webp,png,jpg,jpeg,gif}', { eager: true, import: 'default' }) as Record<string, string>)
    .map(([path, url]) => [path.split('/').pop()!.replace(/\.\w+$/, '').toLowerCase(), url]),
)
/** a touch screen without a mouse: the steps start worded for a phone */
const onPhone = () => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches

/** the ? button for an app's title bar; nothing when the app has no guide */
export function GuideButton({ app, className }: { app: AppId; className: string }) {
  const [open, setOpen] = useState(false)
  if (!GUIDES[app]) return null
  const label = `How ${APP_BY_ID[app].title} works`
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={label} title={label} className={className}>
        <CircleHelp className="h-4 w-4" />
      </button>
      {open && <GuideDialog app={app} onClose={() => setOpen(false)} />}
    </>
  )
}

const stop = (e: { stopPropagation: () => void }) => e.stopPropagation()

function GuideDialog({ app, onClose }: { app: AppId; onClose: () => void }) {
  const topics = GUIDES[app]!.topics
  const [phone, setPhone] = useState(onPhone)
  const [topicIndex, setTopicIndex] = useState(0)
  const [step, setStep] = useState(0)
  const topic = topics[topicIndex]
  const last = topic.steps.length - 1
  const go = (n: number) => setStep(Math.max(0, Math.min(last, n)))
  const pickTopic = (i: number) => { setTopicIndex(i); setStep(0) }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowRight') setStep(s => Math.min(last, s + 1))
      else if (e.key === 'ArrowLeft') setStep(s => Math.max(0, s - 1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, last])
  const swipe = useRef<number | null>(null)
  const current = topic.steps[step]
  const shotKey = `${topic.shots}-${step + 1}`
  const src = (phone && SHOTS[`${shotKey}-phone`]) || SHOTS[shotKey]
  const title = `How ${APP_BY_ID[app].title} works`

  return createPortal(
    <PhoneCtx.Provider value={phone}>
    {/* the guide is drawn on the page itself, but React still passes its events up to the title bar it was opened
        from: stopped here, so selecting text doesn't drag (or double-click maximize) the window behind */}
    <div className="fixed inset-0 z-[1100] flex select-text items-center justify-center p-3 sm:p-6" role="dialog" aria-modal="true" aria-label={title}
      onPointerDown={stop} onPointerMove={stop} onPointerUp={stop} onMouseDown={stop} onDoubleClick={stop} onClick={stop}>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative flex max-h-full w-full max-w-2xl flex-col rounded-2xl border border-slate-700/60 bg-tint-1a1328 shadow-2xl">
        <div className="flex items-center gap-3 border-b border-slate-700/50 p-4">
          <BookOpen className="h-5 w-5 shrink-0 text-purple-300" />
          <h3 className="min-w-0 flex-1 truncate font-display font-semibold text-white">{title}</h3>
          {/* the same steps worded for a computer or a phone */}
          <div className="flex overflow-hidden rounded-lg border border-slate-700 text-xs font-semibold">
            {([[false, 'Computer', Monitor], [true, 'Phone', Smartphone]] as const).map(([p, label, Icon]) => (
              <button key={label} type="button" onClick={() => setPhone(p)} aria-pressed={phone === p} title={label}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 transition ${phone === p ? 'choice-on' : 'text-slate-400 hover:text-white'}`}>
                <Icon className="h-3.5 w-3.5" /><span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-slate-400 hover:text-white"><X className="h-5 w-5" /></button>
        </div>

        {/* the topics; they scroll sideways when they don't fit */}
        <div className="flex gap-1 overflow-x-auto px-4 pt-3" role="tablist">
          {topics.map((t, i) => (
            <button key={t.key} type="button" role="tab" aria-selected={i === topicIndex} onClick={() => pickTopic(i)}
              className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${i === topicIndex ? 'choice-on' : 'text-slate-400 hover:text-white'}`}>
              {t.title}
            </button>
          ))}
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4"
          onTouchStart={e => { swipe.current = e.touches[0].clientX }}
          onTouchEnd={e => {
            if (swipe.current == null) return
            const dx = e.changedTouches[0].clientX - swipe.current
            swipe.current = null
            if (Math.abs(dx) > 40) go(step + (dx < 0 ? 1 : -1))
          }}>
          {(topic.intro || (phone && topic.computerOnly)) && (
            <p className={`text-xs ${phone && topic.computerOnly ? 'text-amber-300' : 'text-slate-400'}`}>
              {phone && topic.computerOnly ? 'This one needs a computer. ' : ''}{topic.intro}
            </p>
          )}
          {/* the picture, kept the same size from step to step so the buttons don't jump */}
          <div className="grid aspect-video w-full place-items-center overflow-hidden rounded-xl border border-slate-700/60 bg-black/30">
            {src ? (
              <a href={src} target="_blank" rel="noopener noreferrer" title="Open the full picture" className="grid h-full w-full place-items-center">
                <img src={src} alt={current.shot ?? ''} className="max-h-full max-w-full object-contain" />
              </a>
            ) : import.meta.env.DEV && current.shot ? (
              // only on the local dev site: what picture this step still needs
              <p className="px-4 text-center text-[11px] text-slate-500">
                Screenshot: {current.shot}<br /><span className="font-mono">src/assets/tutorials/{shotKey}.webp</span>
              </p>
            ) : (
              <span className="grid h-14 w-14 place-items-center rounded-full bg-purple-500/15 font-display text-2xl font-bold text-purple-200">{step + 1}</span>
            )}
          </div>
          <div className="flex gap-3">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-purple-500/20 text-xs font-bold text-purple-200">{step + 1}</span>
            <p className="min-h-[2.75rem] text-sm leading-snug text-slate-300">{current.text}</p>
          </div>
        </div>

        <div className="flex items-center gap-3 border-t border-slate-700/50 px-4 py-3">
          <button type="button" onClick={() => go(step - 1)} disabled={step === 0}
            className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-medium text-slate-300 hover:bg-white/5 disabled:opacity-30">
            <ChevronLeft className="h-4 w-4" />Back
          </button>
          <div className="flex flex-1 items-center justify-center gap-1.5">
            {topic.steps.map((_, i) => (
              <button key={i} type="button" onClick={() => go(i)} aria-label={`Step ${i + 1}`} aria-current={i === step ? 'step' : undefined}
                className={`h-2 rounded-full transition-all ${i === step ? 'w-5 bg-purple-400' : 'w-2 bg-slate-600 hover:bg-slate-500'}`} />
            ))}
          </div>
          {step < last ? (
            <button type="button" onClick={() => go(step + 1)}
              className="inline-flex items-center gap-1 rounded-lg bg-purple-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-purple-500">
              Next<ChevronRight className="h-4 w-4" />
            </button>
          ) : topicIndex < topics.length - 1 ? (
            <button type="button" onClick={() => pickTopic(topicIndex + 1)} title={topics[topicIndex + 1].title}
              className="inline-flex items-center gap-1 rounded-lg bg-purple-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-purple-500">
              Next topic<ChevronRight className="h-4 w-4" />
            </button>
          ) : (
            <button type="button" onClick={onClose}
              className="rounded-lg bg-purple-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-purple-500">Done</button>
          )}
        </div>
      </div>
    </div>
    </PhoneCtx.Provider>,
    document.body,
  )
}

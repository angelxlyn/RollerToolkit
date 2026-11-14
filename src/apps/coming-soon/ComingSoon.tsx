import { Hourglass } from 'lucide-react'
import { AppIcon } from '../../desktop/AppIcon'
import type { AppId } from '../registry'

function ComingSoon({ id, title, text }: { id: AppId; title: string; text: string }) {
  return (
    <div className="h-full min-h-[300px] flex flex-col items-center justify-center text-center gap-3 px-6">
      <AppIcon id={id} size={72} />
      <h2 className="font-display text-2xl font-bold text-white">{title}</h2>
      <p className="text-sm text-slate-400 max-w-md">{text}</p>
      <span className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-fuchsia-400/40 bg-fuchsia-500/10 px-3 py-1 text-xs font-semibold text-fuchsia-200">
        <Hourglass className="h-3.5 w-3.5" />Coming soon
      </span>
    </div>
  )
}

export function HamstersApp() {
  return <ComingSoon id="hamsters" title="Hamsters / Expedition" text="Plan your hamsters' expeditions and track what they bring back." />
}

export function EventsApp() {
  return <ComingSoon id="events" title="Events" text="Current and upcoming RollerCoin events, with what each one rewards." />
}

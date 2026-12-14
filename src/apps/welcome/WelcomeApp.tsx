import { MessageCircle } from 'lucide-react'
import Dashboard from './Dashboard'
import { PREF_SHOW_WELCOME, usePref } from '../../desktop/prefs'

/** About / Welcome: the old home page, plus the "show at startup" choice. */
export default function WelcomeApp() {
  const [show, setShow] = usePref(PREF_SHOW_WELCOME, true)
  return (
    <div className="space-y-6 px-4">
      <Dashboard />
      <div className="mx-6 space-y-2 rounded-2xl border border-slate-700/50 bg-[#1a1328] p-4 text-sm text-slate-300">
        <p className="flex items-start gap-2">
          <MessageCircle className="h-4 w-4 mt-0.5 text-violet-300 shrink-0" />
          <span>
            For suggestions or issues, find me in the general or Pilipino channel on{' '}
            <a href="https://discord.gg/rollercoin" target="_blank" rel="noopener noreferrer" className="text-violet-300 hover:text-violet-200 underline-offset-2 hover:underline">Discord</a>.
          </span>
        </p>
        <p className="text-xs text-slate-400 pl-6">
          RollerToolkit is built for Rollers by{' '}
          <a href="https://rollercoin.com/p/seraphyn" target="_blank" rel="noopener noreferrer" className="text-fuchsia-400 hover:text-fuchsia-300">@notrllyanangel</a>.
        </p>
      </div>
      <label className="mx-6 flex cursor-pointer select-none items-center gap-2 border-t border-slate-800 pt-4 text-sm text-slate-300">
        <input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} className="h-4 w-4 accent-purple-500" />
        Show this window when RollerToolkit opens
      </label>
    </div>
  )
}

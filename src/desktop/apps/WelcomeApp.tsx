import Dashboard from '../../pages/Dashboard'
import { PREF_SHOW_WELCOME, usePref } from '../prefs'

/** About / Welcome: the old home page, plus the "show at startup" choice. */
export default function WelcomeApp() {
  const [show, setShow] = usePref(PREF_SHOW_WELCOME, true)
  return (
    <div className="space-y-6">
      <Dashboard />
      <label className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer select-none border-t border-slate-800 pt-4">
        <input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} className="h-4 w-4 accent-purple-500" />
        Show this window when RollerToolkit opens
      </label>
    </div>
  )
}

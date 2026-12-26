import { useRef, useState } from 'react'
import { SOCIALS, SocialButtons } from '../../components/Socials'
import { FeedbackDialog, useMyFeedback } from '../../components/FeedbackDialog'
import Dashboard from './Dashboard'
import { useStartApp, usePref, PREF_START_APP, PREF_TIP_START_APP } from '../../desktop/prefs'
import { START_OPTIONS } from '../registry'


/** About: the old home page, plus who made it, where to reach them, and the "show at startup" choice. */
export default function WelcomeApp() {
  const [startApp, setStartApp] = useStartApp()
  // a one-time note about choosing the app that opens at start (gone for good after Got it, or once a choice is made
  // anywhere: here, Personalize or the desktop menu)
  const [tipSeen, setTipSeen] = usePref<boolean>(PREF_TIP_START_APP, false)
  const [chosen] = usePref<string | null>(PREF_START_APP, null)
  const startRef = useRef<HTMLSelectElement>(null)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const mine = useMyFeedback()
  return (
    <div className="space-y-6 px-4 pb-2">
      {!tipSeen && !chosen && (
        <div className="mx-6 space-y-2 rounded-xl border border-fuchsia-400/40 bg-fuchsia-500/10 px-4 py-2.5 text-sm text-slate-200">
          <p><span className="font-semibold text-fuchsia-300">Tip:</span> choose which app opens when RollerToolkit opens, or none at all. It's at the bottom of this page, in Personalize, and in the desktop's right-click menu.</p>
          {/* the buttons after the text, at the end */}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => { startRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); startRef.current?.focus() }}
              className="rounded-lg bg-fuchsia-500/80 px-3 py-1.5 text-xs font-semibold text-white hover:bg-fuchsia-500">Choose</button>
            <button type="button" onClick={() => setTipSeen(true)}
              className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10">Got it</button>
          </div>
        </div>
      )}
      <Dashboard />
      {/* footer: about RollerToolkit and how to reach me on the left, my socials on the right */}
      <div className="mx-6 rounded-2xl border border-slate-700/50 bg-gradient-to-r from-tint-1a1328 via-tint-201734 to-tint-1a1328 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-5">
          <div className="min-w-0 flex-1 basis-[240px] max-w-xl space-y-3">
            <div className="flex items-center gap-3">
              <img src="/icons/favicon-96.png" alt="" className="h-12 w-12 shrink-0 object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.5)]" />
              <div>
                <p className="font-display text-lg font-bold leading-tight text-white">Roller<span className="text-purple-300">Toolkit</span></p>
                <p className="text-sm text-slate-400">
                  Built for Rollers by{' '}
                  <a href="https://rollercoin.com/p/seraphyn" target="_blank" rel="noopener noreferrer"
                    className="font-semibold text-fuchsia-300 hover:text-fuchsia-200 hover:underline underline-offset-2">@itsseraphyn</a>
                </p>
              </div>
            </div>
            {/* feedback: a quiet line like the rest of the footer: the in-app form (replies come back here), or Discord */}
            <p className="text-sm text-slate-400">
              Have suggestions or found an issue?{' '}
              <button type="button" onClick={() => setFeedbackOpen(true)}
                className="inline font-semibold text-purple-300 underline-offset-2 hover:text-purple-200 hover:underline">
                Send feedback
                {mine.unread > 0 && (
                  <span className="ml-1 inline-flex h-4 min-w-4 align-[1px] items-center justify-center rounded-full bg-fuchsia-500 px-1 text-[9px] font-bold text-white no-underline" title="New reply">{mine.unread}</span>
                )}
              </button>
              {' '}or reach out to me in #general or #chat-pilipino on{' '}
              <a href="https://discord.gg/rollercoin" target="_blank" rel="noopener noreferrer" className="text-[#8f99ff] hover:text-white hover:underline underline-offset-2">RollerCoin's Discord</a>.
            </p>
            <p className="text-xs leading-relaxed text-slate-500">
              RollerToolkit is an independent project and is not officially affiliated with RollerCoin. This website was created to provide helpful tools and guides for the RollerCoin community.
            </p>
            {/* privacy: what the site keeps and where (no cookies of its own, no ads, nothing sold) */}
            <details className="group text-xs leading-relaxed text-slate-500">
              <summary className="cursor-pointer list-none font-semibold text-slate-400 hover:text-slate-200">
                Privacy <span className="inline-block transition-transform group-open:rotate-90">›</span>
              </summary>
              <div className="mt-2 space-y-2">
                {([
                  ['Data stored on your device', 'Your settings, imported data and inventory are stored locally in your browser and are not uploaded to our servers. You can remove them at any time by clearing this site\'s data in your browser.'],
                  ['RollerCoin profiles', 'When you look up a username, RollerToolkit retrieves only the public profile information that RollerCoin displays to all visitors.'],
                  ['Feedback', 'Feedback submissions, including any contact details you choose to provide, are stored so that we can review and respond to them. Submissions are associated with an anonymous identifier stored in your browser, not with your identity.'],
                  ['Analytics', 'We use Vercel Web Analytics to measure site traffic. It does not use cookies or collect personal information.'],
                  ['Third-party services', 'Cryptocurrency prices are provided by Binance and CoinGecko, and game images are loaded from RollerCoin. Fonts are hosted on this site. Embedded videos are provided by YouTube, which may set cookies once a video is played.'],
                  ['Advertising', 'RollerToolkit does not display advertisements, use tracking cookies, or sell or share your information.'],
                ] as const).map(([title, body]) => (
                  <p key={title}><span className="font-semibold text-slate-400">{title}.</span> {body}</p>
                ))}
              </div>
            </details>
          </div>
          {SOCIALS.length > 0 && (
            <div className="w-full max-w-[340px]">
              <p className="mb-2.5 font-display text-xs font-bold uppercase tracking-widest text-slate-300">Follow me</p>
              <SocialButtons />
            </div>
          )}
        </div>
      </div>
      <FeedbackDialog open={feedbackOpen} onClose={() => setFeedbackOpen(false)} tool="About" mine={mine} />
      <label className="mx-6 flex flex-wrap select-none items-center gap-2 text-sm text-slate-400">
        Open when RollerToolkit opens:
        <select ref={startRef} value={startApp} onChange={e => setStartApp(e.target.value)}
          className="h-8 rounded-lg border border-white/10 bg-white/[0.06] px-2.5 text-sm text-white focus:border-purple-400 focus:outline-none [&>option]:bg-tint-1a1328">
          {START_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
    </div>
  )
}

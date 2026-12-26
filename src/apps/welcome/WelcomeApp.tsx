import { Youtube, Instagram } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { FeedbackDialog, useMyFeedback } from '../../components/FeedbackDialog'
import Dashboard from './Dashboard'
import { useStartApp, usePref, PREF_START_APP, PREF_TIP_START_APP } from '../../desktop/prefs'
import { START_OPTIONS } from '../registry'

/** brand marks lucide doesn't have (paths from Simple Icons) */
const XLogo = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden>
    <path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z" />
  </svg>
)
const TikTokLogo = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden>
    <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z" />
  </svg>
)

const DiscordLogo = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden>
    <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
  </svg>
)

const TelegramLogo = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden>
    <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
  </svg>
)

/** my socials, shown as buttons in the footer (one with no link yet is left out) */
const SOCIALS: { label: string; site: string; url: string; icon: ReactNode; color: string }[] = [
  { label: '@itsseraphynx', site: 'YouTube', url: 'https://www.youtube.com/@itsseraphynx', icon: <Youtube className="h-4 w-4" />, color: '#ff3b3b' },
  { label: '@itsseraphynx', site: 'X', url: 'https://x.com/itsseraphynx', icon: <XLogo />, color: '#e7e9ea' },
  { label: '@itsseraphyn', site: 'Instagram', url: 'https://www.instagram.com/itsseraphyn/', icon: <Instagram className="h-4 w-4" />, color: '#f06292' },
  { label: '@itsseraphyn', site: 'Discord', url: 'https://discord.com/users/1163354209639477259', icon: <DiscordLogo />, color: '#8f99ff' },
  { label: '@itsseraphyn', site: 'Telegram', url: 'https://t.me/itsseraphyn', icon: <TelegramLogo />, color: '#2aabee' },
  { label: 'TikTok', site: 'TikTok', url: '', icon: <TikTokLogo />, color: '#25f4ee' },
].filter(sc => sc.url)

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
        <div className="mx-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-fuchsia-400/40 bg-fuchsia-500/10 px-4 py-2.5 text-sm text-slate-200">
          <p className="min-w-0 flex-1"><span className="font-semibold text-fuchsia-300">New:</span> choose which app opens when RollerToolkit opens, or none at all. It's at the bottom of this page, in Personalize, and in the desktop's right-click menu.</p>
          <div className="flex shrink-0 gap-2">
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
              {/* two a row when they fit, one a row in a narrow window */}
              <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(155px, 1fr))' }}>
                {SOCIALS.map(sc => (
                  <a key={sc.url} href={sc.url} target="_blank" rel="noopener noreferrer" title={sc.site}
                    className="flex min-w-0 items-center gap-2.5 rounded-lg border border-black/60 bg-slate-800/80 px-3.5 py-2.5 text-sm font-semibold text-slate-100 shadow-[0_3px_0_rgba(0,0,0,0.55)] transition hover:-translate-y-0.5 hover:bg-slate-700/80 hover:text-white active:translate-y-0.5 active:shadow-none">
                    <span className="shrink-0" style={{ color: sc.color }}>{sc.icon}</span><span className="truncate">{sc.label}</span>
                  </a>
                ))}
              </div>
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

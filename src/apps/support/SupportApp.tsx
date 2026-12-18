import { ExternalLink, Heart, Link2 } from 'lucide-react'
import { useState } from 'react'
import { DonationList } from './DonationList'

const REFERRAL_GAMES = [
  {
    name: 'RollerCoin',
    description: 'Collect and upgrade virtual miners, build your mining room, and earn crypto rewards.',
    url: 'https://rollercoin.com/?r=lszmjib0',
    icon: 'https://rollercoin.com/favicon.ico',
  },
]

export default function SupportApp() {
  const [tab, setTab] = useState<'donation' | 'referrals'>('donation')

  return (
    <div className="max-w-lg mx-auto space-y-5">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-fuchsia-500/10 border border-fuchsia-500/20 flex items-center justify-center">
          <Heart className="w-5 h-5 text-fuchsia-400" />
        </div>
        <h2 className="font-display font-bold text-xl text-white">Support the project</h2>
      </div>

      <div role="tablist" aria-label="Support options" className="grid grid-cols-2 rounded-xl border border-slate-700/60 bg-tint-100c19 p-1">
        <button
          id="support-donation-tab"
          type="button"
          role="tab"
          aria-selected={tab === 'donation'}
          aria-controls="support-donation-panel"
          onClick={() => setTab('donation')}
          className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold transition ${tab === 'donation' ? 'bg-fuchsia-500/15 text-fuchsia-200' : 'text-slate-400 hover:text-white'}`}
        >
          <Heart className="h-4 w-4" />
          Donation
        </button>
        <button
          id="support-referrals-tab"
          type="button"
          role="tab"
          aria-selected={tab === 'referrals'}
          aria-controls="support-referrals-panel"
          onClick={() => setTab('referrals')}
          className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold transition ${tab === 'referrals' ? 'bg-fuchsia-500/15 text-fuchsia-200' : 'text-slate-400 hover:text-white'}`}
        >
          <Link2 className="h-4 w-4" />
          Referrals
        </button>
      </div>

      {tab === 'donation' ? (
        <section id="support-donation-panel" role="tabpanel" aria-labelledby="support-donation-tab" className="space-y-4">
          <p className="text-sm leading-relaxed text-slate-300">
            If RollerToolkit has helped you and you&apos;d like to support it, you can donate below.
            Every amount is much appreciated, but it&apos;s completely optional.
          </p>
          <div className="rounded-2xl border border-slate-700/50 bg-tint-1a1328 p-2">
            <DonationList />
          </div>
        </section>
      ) : (
        <section id="support-referrals-panel" role="tabpanel" aria-labelledby="support-referrals-tab" className="space-y-4">
          <p className="text-sm leading-relaxed text-slate-300">Web3 games I play and their referral links.</p>
          <p className="rounded-xl border border-amber-400/20 bg-amber-400/5 px-3 py-2.5 text-xs leading-relaxed text-amber-100/80">
            Referral links may reward me if you sign up. These games involve financial risk; this is not financial advice.
            Please do your own research before participating.
          </p>
          <div className="space-y-3">
            {REFERRAL_GAMES.map(game => (
              <a
                key={game.name}
                href={game.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group block rounded-2xl border border-slate-700/50 bg-tint-1a1328 p-4 transition hover:border-fuchsia-400/40 hover:bg-tint-21182f"
              >
                <div className="flex items-center gap-3">
                  <div className="relative flex h-12 w-12 shrink-0 items-center justify-center font-bold text-fuchsia-300">
                    <span>{game.name[0]}</span>
                    <img
                      src={game.icon}
                      alt=""
                      className="absolute inset-0 h-full w-full object-contain"
                      onError={e => { e.currentTarget.style.display = 'none' }}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-bold text-white">{game.name}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-slate-300">{game.description}</p>
                  </div>
                </div>
                <span className="mt-3 flex items-center justify-between rounded-xl border border-fuchsia-400/20 bg-fuchsia-500/10 px-3 py-2.5 text-sm font-semibold text-fuchsia-200 transition group-hover:border-fuchsia-400/40 group-hover:bg-fuchsia-500/15">
                  Visit {game.name}
                  <ExternalLink className="h-4 w-4" />
                </span>
              </a>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

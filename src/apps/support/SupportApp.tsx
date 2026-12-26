import { Heart, Link2, Users } from 'lucide-react'
import { useState } from 'react'
import { DonationList } from './DonationList'
import { SocialButtons } from '../../components/Socials'

// the apps and games I use, with my referral links
const REFERRAL_GAMES = [
  {
    name: 'RollerCoin',
    description: 'Collect and upgrade virtual miners, build your mining room, and earn crypto rewards.',
    url: 'https://rollercoin.com/?r=lszmjib0',
    icon: 'https://t.me/i/userpic/320/RollerCoinOfficial.jpg',   // RollerCoin's own logo, sharper than its 16px favicon
  },
  {
    name: 'RollerTap Bot',
    description: 'Earn rewards by tapping, then transfer them to your RollerCoin account.',
    url: 'https://t.me/rollertap_bot?start=6902220846',
    icon: 'https://t.me/i/userpic/320/rollertap_bot.jpg',        // the bot's own picture
  },
  {
    name: 'Sunflower Land',
    description: 'A farming game: plant crops, gather resources, craft and trade with other players.',
    url: 'https://sunflower-land.com/play/?ref=meowrf',
    icon: 'https://sunflower-land.com/favicon.ico',
  },
  {
    name: 'Honeygain',
    description: 'An app that pays you for sharing your unused internet connection.',
    url: 'https://join.honeygain.com/LYN234A881',
    icon: 'https://www.honeygain.com/favicon.ico',
  },
  {
    name: 'Chainers',
    description: 'A growing web3 game where you can get free NFTs or tokens daily, and gather free cards to progress.',
    url: 'https://chainers.io/?r=mg81n193',
    icon: 'https://t.me/i/userpic/320/chainersnft.jpg',          // Chainers' logo (their site's icons can't be loaded from here)
  },
]

export default function SupportApp() {
  const [tab, setTab] = useState<'socials' | 'referrals' | 'donation'>('socials')

  return (
    <div className="max-w-lg mx-auto space-y-5">
      {/* no picture: the title bar already shows the app's icon */}
      <h2 className="font-display font-bold text-xl text-white">Be Part of the Journey</h2>

      <div role="tablist" aria-label="Support options" className="grid grid-cols-3 rounded-xl border border-slate-700/60 bg-tint-100c19 p-1">
        <button
          id="support-socials-tab"
          type="button"
          role="tab"
          aria-selected={tab === 'socials'}
          aria-controls="support-socials-panel"
          onClick={() => setTab('socials')}
          className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold transition ${tab === 'socials' ? 'bg-fuchsia-500/15 text-fuchsia-200' : 'text-slate-400 hover:text-white'}`}
        >
          <Users className="h-4 w-4" />
          Socials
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
      </div>

      {/* socials first (the default), then referrals, then donation */}
      {tab === 'socials' ? (
        <section id="support-socials-panel" role="tabpanel" aria-labelledby="support-socials-tab" className="space-y-4">
          <p className="text-sm leading-relaxed text-slate-300">
            Following me is a free way to help: you get updates on RollerToolkit and RollerCoin, and it helps the project reach more players.
          </p>
          <SocialButtons big />
        </section>
      ) : tab === 'donation' ? (
        <section id="support-donation-panel" role="tabpanel" aria-labelledby="support-donation-tab" className="space-y-4">
          <p className="text-sm leading-relaxed text-slate-300">
            If RollerToolkit has been helpful to you and you&apos;d like to show your support, you can make a donation below. Every amount is greatly appreciated.
          </p>
          <div className="rounded-2xl border border-slate-700/50 bg-tint-1a1328 p-2">
            <DonationList />
          </div>
        </section>
      ) : (
        <section id="support-referrals-panel" role="tabpanel" aria-labelledby="support-referrals-tab" className="space-y-4">
          {/* the disclaimer, in the theme colour (not a warning gold) */}
          <p className="rounded-xl border border-purple-400/25 bg-purple-500/10 px-3 py-2.5 text-xs leading-relaxed text-slate-300">
            <b className="text-purple-200">Disclaimer:</b> RollerToolkit is an independent project and is not affiliated with the platforms listed.
            Using these referral links may help support the project. Nothing here is financial advice (NFA). Please do your own
            research (DYOR) and review each platform&apos;s terms before joining.
          </p>
          <div className="space-y-3">
            {REFERRAL_GAMES.map(game => (
              // the whole card opens the link
              <a
                key={game.name}
                href={game.url}
                target="_blank"
                rel="noopener noreferrer"
                title={`Open ${game.name}`}
                className="group block rounded-2xl border border-slate-700/50 bg-tint-1a1328 p-4 transition hover:border-purple-400/50 hover:bg-tint-21182f focus-visible:border-purple-400 focus-visible:outline-none"
              >
                <div className="flex items-center gap-3">
                  {/* the app's own picture, no box around it (its first letter if it doesn't load) */}
                  <div className="relative grid h-11 w-11 shrink-0 place-items-center font-bold text-purple-200">
                    <span>{game.name[0]}</span>
                    <img src={game.icon} alt="" className="absolute inset-0 h-full w-full rounded-xl object-cover" onError={e => { e.currentTarget.style.display = 'none' }} />
                  </div>
                  <h3 className="min-w-0 flex-1 font-bold text-white">
                    {game.name}
                  </h3>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-slate-300">{game.description}</p>
              </a>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

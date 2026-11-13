import { Heart, MessageCircle } from 'lucide-react'
import { DonationList } from '../../components/support/DonationList'

export default function SupportApp() {
  return (
    <div className="max-w-lg mx-auto space-y-5">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-fuchsia-500/10 border border-fuchsia-500/20 flex items-center justify-center">
          <Heart className="w-5 h-5 text-fuchsia-400" />
        </div>
        <div>
          <h2 className="font-display font-bold text-xl text-white">Support the project</h2>
          <p className="text-xs text-slate-400">Completely optional but appreciated ❣️</p>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-700/50 bg-[#1a1328] p-2">
        <DonationList />
      </div>

      <div className="rounded-2xl border border-slate-700/50 bg-[#1a1328] p-4 text-sm text-slate-300 space-y-2">
        <p className="flex items-start gap-2">
          <MessageCircle className="h-4 w-4 mt-0.5 text-violet-300 shrink-0" />
          <span>
            For suggestions or issues, find me in the general or Pilipino channel on{' '}
            <a href="https://discord.gg/rollercoin" target="_blank" rel="noopener noreferrer" className="text-violet-300 hover:text-violet-200 underline-offset-2 hover:underline">Discord</a>.
          </span>
        </p>
        <p className="text-xs text-slate-500">
          RollerToolkit is built for Rollers by{' '}
          <a href="https://rollercoin.com/p/johann" target="_blank" rel="noopener noreferrer" className="text-fuchsia-400 hover:text-fuchsia-300">@notrllyanangel</a>.
        </p>
      </div>
    </div>
  )
}

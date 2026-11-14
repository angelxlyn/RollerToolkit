import { Heart } from 'lucide-react'
import { DonationList } from '../../components/support/DonationList'

export default function SupportApp() {
  return (
    <div className="max-w-lg mx-auto space-y-5">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-fuchsia-500/10 border border-fuchsia-500/20 flex items-center justify-center">
          <Heart className="w-5 h-5 text-fuchsia-400" />
        </div>
        <h2 className="font-display font-bold text-xl text-white">Support the project</h2>
      </div>

      <p className="text-sm text-slate-300 leading-relaxed">
        If RollerToolkit has helped you and you'd like to support it, you can donate below.
        Every amount is much appreciated, but it's completely optional ❣️ The tools stay free either way.
      </p>

      <div className="rounded-2xl border border-slate-700/50 bg-[#1a1328] p-2">
        <DonationList />
      </div>

    </div>
  )
}

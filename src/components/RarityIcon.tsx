import { useState } from 'react'
import { cn } from '../lib/utils'
import common from '../assets/rarities/common.png'
import uncommon from '../assets/rarities/uncommon.png'
import rare from '../assets/rarities/rare.png'
import epic from '../assets/rarities/epic.png'
import legendary from '../assets/rarities/legendary.png'
import unreal from '../assets/rarities/unreal.png'
import legacy from '../assets/rarities/legacy.png'

/**
 * RollerCoin's own rarity icons, saved once in src/assets/rarities so the site doesn't load
 * them from rollercoin.com. All are the same shape (33×24; legacy 22×16).
 */
const ICONS: Record<string, string> = { common, uncommon, rare, epic, legendary, unreal, legacy }

export const RARITY_LABEL: Record<string, string> = {
  common: 'Common', uncommon: 'Uncommon', rare: 'Rare', epic: 'Epic', legendary: 'Legendary', unreal: 'Unreal', legacy: 'Legacy',
}

export function RarityIcon({ rarity, size = 16, className }: { rarity: string; size?: number; className?: string }) {
  const key = rarity.toLowerCase()
  const src = ICONS[key]
  const [failed, setFailed] = useState(false)
  const label = RARITY_LABEL[key] ?? rarity
  // if the icon can't be shown on someone's device, show the rarity's name instead
  if (!src || failed) return <span className={cn('inline-block shrink-0 text-[11px] leading-none text-slate-300', className)}>{label}</span>
  return (
    <img src={src} alt={label} title={label} onError={() => setFailed(true)}
      className={cn('inline-block shrink-0', className)}
      style={{ height: size, width: Math.round(size * 33 / 24), imageRendering: 'pixelated' }} />
  )
}

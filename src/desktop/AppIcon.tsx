import { useState } from 'react'
import { cn } from '../lib/utils'
import { APP_BY_ID, type AppId } from '../apps/registry'
import { APP_ICON_URL } from './assets'

/** An app's icon: the picture from src/assets/desktop-icons if there is one, else a built-in tile. */
export function AppIcon({ id, size = 48, className }: { id: AppId; size?: number; className?: string }) {
  const app = APP_BY_ID[id]
  const url = APP_ICON_URL[id]
  const [broken, setBroken] = useState(false)
  if (url && !broken) {
    return (
      <img
        src={url} alt="" draggable={false} onError={() => setBroken(true)}
        className={cn('object-contain select-none drop-shadow-[0_3px_4px_rgba(0,0,0,0.55)]', className)}
        style={{ width: size, height: size }}
      />
    )
  }
  const Icon = app.icon
  return (
    <span
      className={cn(
        'inline-flex items-center justify-center rounded-[22%] bg-gradient-to-br border border-white/25',
        'shadow-[inset_0_2px_0_rgba(255,255,255,0.25),inset_0_-3px_0_rgba(0,0,0,0.25),0_3px_6px_rgba(0,0,0,0.5)]',
        app.tint, className,
      )}
      style={{ width: size, height: size }}
    >
      <Icon className="text-white drop-shadow" style={{ width: size * 0.52, height: size * 0.52 }} strokeWidth={2.2} />
    </span>
  )
}

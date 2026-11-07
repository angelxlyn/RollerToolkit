import React, { useEffect, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  Calculator,
  Wrench,
  Monitor,
  Search,
  ChevronLeft,
} from 'lucide-react'
import { cn } from '../../lib/utils'
import { NAV_ITEMS } from '../../constants'

const ICONS: Record<string, React.ElementType> = {
  dashboard:  LayoutDashboard,
  earnings:   Calculator,
  parts:      Wrench,
  simulator:  Monitor,
  miners:     Search,
}

export const SIDEBAR_COLLAPSED = 72
export const SIDEBAR_EXPANDED  = 240

interface SidebarProps {
  collapsed:  boolean
  onToggle:   () => void
}

/**
 * "Sliding door" sidebar: the logo and icons never move or resize. Only the
 * sidebar's edge slides, revealing the labels, while the header and page
 * content slide by the same amount with the same timing (see Layout/Header).
 */
export function Sidebar({ collapsed, onToggle }: SidebarProps) {
  const location = useLocation()
  // Tooltip for the collapsed rail. It uses position: fixed so it can sit
  // outside the sidebar, which clips its content for the sliding effect.
  const [tip, setTip] = useState<{ label: string; top: number } | null>(null)

  useEffect(() => { setTip(null) }, [collapsed, location.pathname])

  const showTip = (label: string) => (e: React.MouseEvent<HTMLElement>) => {
    if (!collapsed) return
    const r = e.currentTarget.getBoundingClientRect()
    setTip({ label, top: r.top + r.height / 2 })
  }

  // Labels fade in after the door starts opening and vanish as soon as it starts closing
  const labelClass = cn(
    'whitespace-nowrap transition-opacity',
    collapsed ? 'opacity-0 duration-100' : 'opacity-100 duration-200 delay-100',
  )

  return (
    <aside
      style={{ width: collapsed ? SIDEBAR_COLLAPSED : SIDEBAR_EXPANDED }}
      className="fixed left-0 top-0 h-full bg-[#1a1328] border-r border-slate-700/50 z-40 flex flex-col overflow-hidden transition-[width] duration-300 ease-in-out"
    >
      {/* Logo: fixed size and position, the brand name is revealed beside it */}
      <div className="flex items-center gap-3 pl-[14px] h-16 border-b border-slate-700/50 shrink-0">
        <img
          src="/icons/logo-face-96.png"
          alt="RollerToolkit"
          width={44}
          height={44}
          className="w-11 h-11 rounded-full shrink-0 ring-2 ring-purple-500/40 shadow-[0_0_14px_rgba(168,85,247,0.35)]"
          onError={(e) => { (e.target as HTMLImageElement).style.visibility = 'hidden' }}
        />
        <span className={cn('font-display font-bold text-white text-lg tracking-wide', labelClass)}>
          Roller<span className="text-purple-400">Toolkit</span>
        </span>
      </div>

      {/* Nav items */}
      <nav className="flex-1 py-4 px-3 space-y-1 overflow-y-auto overflow-x-hidden">
        {NAV_ITEMS.map(item => {
          const Icon     = ICONS[item.id]
          const isActive = location.pathname === item.path ||
            (item.path !== '/' && location.pathname.startsWith(item.path))

          return (
            <NavLink
              key={item.id}
              to={item.path}
              aria-label={item.label}
              onMouseEnter={showTip(item.label)}
              onMouseLeave={() => setTip(null)}
              className={cn(
                // nav px-3 (12px) + 1px border + pl-[13px] = 26px, centring the 20px icon in the 72px rail
                'flex items-center gap-3 h-10 pl-[13px] pr-3 rounded-xl overflow-hidden border',
                'transition-colors duration-200 group',
                isActive
                  ? 'bg-purple-500/15 text-purple-400 border-purple-500/20'
                  : 'text-slate-400 hover:text-white hover:bg-slate-700/50 border-transparent',
              )}
            >
              <Icon className={cn('h-5 w-5 shrink-0', isActive ? 'text-purple-400' : 'text-slate-400 group-hover:text-white')} />
              <span className={cn('text-sm font-medium', labelClass)}>{item.label}</span>
            </NavLink>
          )
        })}
      </nav>

      {/* Collapse toggle */}
      <div className="p-2 border-t border-slate-700/50 shrink-0">
        <button
          onClick={onToggle}
          className="flex items-center justify-center w-full h-9 rounded-xl text-slate-400 hover:text-white hover:bg-slate-700/50 transition-colors duration-200"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
        >
          <ChevronLeft className={cn('h-4 w-4 transition-transform duration-300', collapsed && 'rotate-180')} />
        </button>
      </div>

      {/* Collapsed-rail tooltip */}
      {collapsed && tip && (
        <div
          role="tooltip"
          style={{ top: tip.top, left: SIDEBAR_COLLAPSED + 8 }}
          className="fixed -translate-y-1/2 px-2 py-1 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white whitespace-nowrap pointer-events-none z-50 shadow-lg"
        >
          {tip.label}
        </div>
      )}
    </aside>
  )
}

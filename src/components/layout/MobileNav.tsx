import React from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  Calculator,
  Wrench,
  Monitor,
  Search,
} from 'lucide-react'
import { cn } from '../../lib/utils'
import { NAV_ITEMS } from '../../constants'

const ICONS: Record<string, React.ElementType> = {
  dashboard: LayoutDashboard,
  earnings:  Calculator,
  parts:     Wrench,
  simulator: Monitor,
  miners:    Search,
}

export function MobileNav() {
  const location = useLocation()

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 md:hidden bg-[#1a1d27]/95 backdrop-blur-md border-t border-slate-700/50">
      <div className="flex items-center justify-around px-2 py-2 safe-area-bottom">
        {NAV_ITEMS.map(item => {
          const Icon     = ICONS[item.id]
          const isActive = location.pathname === item.path ||
            (item.path !== '/' && location.pathname.startsWith(item.path))

          return (
            <NavLink
              key={item.id}
              to={item.path}
              className={cn(
                'flex flex-col items-center gap-1 px-3 py-1.5 rounded-xl transition-all duration-200 min-w-[56px]',
                isActive ? 'text-orange-400' : 'text-slate-500 hover:text-slate-300',
              )}
            >
              <Icon className="h-5 w-5" />
              <span className="text-[10px] font-medium">{item.label.split(' ')[0]}</span>
            </NavLink>
          )
        })}
      </div>
    </nav>
  )
}
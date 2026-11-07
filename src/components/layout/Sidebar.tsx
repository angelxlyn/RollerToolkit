import React from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  LayoutDashboard,
  Calculator,
  Wrench,
  Monitor,
  Search,
  ChevronLeft,
  ChevronRight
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

interface SidebarProps {
  collapsed:  boolean
  onToggle:   () => void
}

export function Sidebar({ collapsed, onToggle }: SidebarProps) {
  const location = useLocation()

  return (
    <motion.aside
      animate={{ width: collapsed ? 72 : 240 }}
      transition={{ duration: 0.25, ease: 'easeInOut' }}
      className={cn(
        "fixed left-0 top-0 h-full bg-[#1a1328] border-r border-slate-700/50 z-40 flex flex-col",
        collapsed ? "overflow-visible" : "overflow-hidden"
      )}
    >
      {/* Logo */}
      <div className="flex items-center gap-3 px-4 h-16 border-b border-slate-700/50 shrink-0">
        <img
          src="/icons/hamster-devil.png"
          alt="Logo"
          className="w-11 h-11 md:w-12 md:h-12 object-contain shrink-0 [image-rendering:pixelated]"
          onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
        />
        <AnimatePresence>
          {!collapsed && (
            <motion.div
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: 0.15 }}
              className="overflow-hidden"
            >
              <span className="font-display font-bold text-white text-lg tracking-wide whitespace-nowrap">
                Roller<span className="text-purple-400">Toolkit</span>
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Nav items */}
      <nav className={cn('flex-1 py-4 px-2 space-y-1', collapsed ? 'overflow-visible' : 'overflow-y-auto')}>
        {NAV_ITEMS.map(item => {
          const Icon    = ICONS[item.id]
          const isActive = location.pathname === item.path ||
            (item.path !== '/' && location.pathname.startsWith(item.path))

          return (
            <NavLink
              key={item.id}
              to={item.path}
              className={cn(
                'flex items-center rounded-xl transition-all duration-200 group relative py-2.5',
                collapsed ? 'justify-center w-10 h-10 mx-auto' : 'gap-3 px-3 w-auto',
                isActive
                  ? 'bg-purple-500/15 text-purple-400 border border-purple-500/20'
                  : 'text-slate-400 hover:text-white hover:bg-slate-700/50 border border-transparent',
              )}
            >
              <Icon className={cn('h-5 w-5 shrink-0', isActive ? 'text-purple-400' : 'text-slate-400 group-hover:text-white')} />

              <AnimatePresence>
                {!collapsed && (
                  <motion.span
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -8 }}
                    transition={{ duration: 0.15 }}
                    className="text-sm font-medium whitespace-nowrap overflow-hidden"
                  >
                    {item.label}
                  </motion.span>
                )}
              </AnimatePresence>

              {/* Tooltip when collapsed */}
              {collapsed && (
                <div className="absolute left-full ml-3 px-2 py-1 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white whitespace-nowrap opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity duration-200 z-50 shadow-lg font-sans">
                  {item.label}
                </div>
              )}
            </NavLink>
          )
        })}
      </nav>

      {/* Collapse toggle */}
      <div className="p-2 border-t border-slate-700/50 shrink-0">
        <button
          onClick={onToggle}
          className="flex items-center justify-center w-full h-9 rounded-xl text-slate-400 hover:text-white hover:bg-slate-700/50 transition-all duration-200"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed
            ? <ChevronRight className="h-4 w-4" />
            : <ChevronLeft  className="h-4 w-4" />
          }
        </button>
      </div>
    </motion.aside>
  )
}
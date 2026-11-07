import React from 'react'
import { useLocation } from 'react-router-dom'
import { Menu, Sun, Moon } from 'lucide-react'
import { cn } from '../../lib/utils'
import { Button } from '../ui/Button'
import { NAV_ITEMS } from '../../constants'

interface HeaderProps {
  collapsed:    boolean
}

// Map path to page title
function getPageTitle(pathname: string): string {
  if (pathname === '/') return 'Dashboard'
  const found = NAV_ITEMS.find(
    item => item.path !== '/' && pathname.startsWith(item.path)
  )
  return found?.label ?? 'Roller Toolkit'
}

export function Header({ collapsed }: HeaderProps) {
  const location = useLocation()
  const title    = getPageTitle(location.pathname)

  return (
    <header
      className={cn(
        'fixed top-0 right-0 h-16 bg-[#1a1d27]/80 backdrop-blur-md',
        'border-b border-slate-700/50 z-30 flex items-center px-6 gap-4',
        'transition-all duration-250 left-0',
        collapsed ? 'md:left-[72px]' : 'md:left-[240px]'
      )}
    >
      {/* Page title */}
      <div className="flex-1 min-w-0">
        <h1 className="font-display font-bold text-white text-xl tracking-wide truncate">
          {title}
        </h1>
      </div>
    </header>
  )
}
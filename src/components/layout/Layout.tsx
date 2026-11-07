import React, { useState, useEffect } from 'react'
import { Outlet } from 'react-router-dom'
import { Sidebar }   from './Sidebar'
import { Header }    from './Header'
import { MobileNav } from './MobileNav'
import { Footer }    from './Footer'
import { ToastContainer } from '../ui/Toast'
import { useToast } from '../../hooks/useToast'
import { LS_KEYS } from '../../constants'
import { cn } from '../../lib/utils'

// Global toast context — simple singleton approach
let _toast: ReturnType<typeof useToast> | null = null
export function getToast() { return _toast }

export function Layout() {
  const [collapsed,  setCollapsed]  = useState(() => {
    return localStorage.getItem('sidebar_collapsed') === 'true'
  })
  const [darkMode,   setDarkMode]   = useState(() => {
    return localStorage.getItem(LS_KEYS.THEME) !== 'light'
  })

  const toast = useToast()
  _toast = toast

  // Persist sidebar state
  useEffect(() => {
    localStorage.setItem('sidebar_collapsed', String(collapsed))
  }, [collapsed])

  // Apply dark/light class to root
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode)
    localStorage.setItem(LS_KEYS.THEME, darkMode ? 'dark' : 'light')
  }, [darkMode])

  return (
    <div className="min-h-screen bg-[#0f0b17] text-white font-body">
      {/* Sidebar — desktop only */}
      <div className="hidden md:block">
        <Sidebar
          collapsed={collapsed}
          onToggle={() => setCollapsed(c => !c)}
        />
      </div>

      {/* Header */}
      <Header
        collapsed={collapsed}
      />

      {/* Main content */}
      <main
        className={cn(
          'transition-[padding] duration-300 ease-in-out pt-16 pb-16 md:pb-0 min-h-screen flex flex-col',
          collapsed ? 'md:pl-[72px]' : 'md:pl-[240px]'
        )}
      >
        <div className="p-4 sm:p-6 max-w-[1600px] mx-auto w-full flex-1">
          <Outlet />
        </div>
        <Footer />
      </main>

      {/* Mobile bottom nav */}
      <MobileNav />

      {/* Toast notifications */}
      <ToastContainer toasts={toast.toasts} onRemove={toast.removeToast} />
    </div>
  )
}
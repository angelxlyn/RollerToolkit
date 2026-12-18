import React from 'react'
import { cn } from '../../lib/utils'

interface SpinnerProps {
  size?:      'sm' | 'md' | 'lg' | 'xl'
  className?: string
  label?:     string
}

export function Spinner({ size = 'md', className, label }: SpinnerProps) {
  const sizes = {
    sm: 'h-4 w-4 border-2',
    md: 'h-8 w-8 border-2',
    lg: 'h-12 w-12 border-[3px]',
    xl: 'h-16 w-16 border-4',
  }

  return (
    <div className={cn('flex flex-col items-center justify-center gap-3', className)}>
      <div
        className={cn(
          'rounded-full border-slate-700 border-t-purple-500 animate-spin',
          sizes[size],
        )}
      />
      {label && (
        <p className="text-sm text-slate-400 animate-pulse">{label}</p>
      )}
    </div>
  )
}

// Full-page loading screen
export function PageLoader({ label = 'Loading...' }: { label?: string }) {
  return (
    <div className="fixed inset-0 bg-tint-0f0b17 flex items-center justify-center z-50">
      <div className="flex flex-col items-center gap-4">
        <div className="relative">
          <div className="h-16 w-16 rounded-full border-4 border-slate-800 border-t-purple-500 animate-spin" />
          <div className="absolute inset-2 rounded-full border-4 border-slate-800 border-b-purple-300 animate-spin" style={{ animationDirection: 'reverse', animationDuration: '0.8s' }} />
        </div>
        <p className="text-slate-400 text-sm font-medium animate-pulse">{label}</p>
      </div>
    </div>
  )
}
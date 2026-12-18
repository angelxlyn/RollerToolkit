import React from 'react'
import { cn } from '../../lib/utils'

interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'info' | 'orange'
  size?:    'sm' | 'md'
}

export function Badge({
  variant = 'default',
  size    = 'md',
  className,
  children,
  ...props
}: BadgeProps) {
  const variants = {
    default: 'bg-slate-700 text-slate-300 border-slate-600',
    success: 'bg-green-900/50 text-green-400 border-green-700/50',
    warning: 'bg-amber-900/50 text-amber-400 border-amber-700/50',
    danger:  'bg-red-900/50 text-red-400 border-red-700/50',
    info:    'bg-blue-900/50 text-blue-400 border-blue-700/50',
    orange:  'bg-purple-900/50 text-purple-400 border-purple-700/50',
  }

  const sizes = {
    sm: 'px-1.5 py-0.5 text-[10px]',
    md: 'px-2 py-0.5 text-xs',
  }

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md border font-medium',
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    >
      {children}
    </span>
  )
}

// Rarity badge with correct colors
interface RarityBadgeProps {
  rarity:    string
  size?:     'sm' | 'md'
  showIcon?: boolean
  className?: string
}

const RARITY_STYLES: Record<string, { bg: string; text: string; border: string; label: string }> = {
  common:    { bg: 'bg-slate-700/50',   text: 'text-slate-300',  border: 'border-slate-600',   label: 'Common'    },
  uncommon:  { bg: 'bg-green-900/50',   text: 'text-green-400',  border: 'border-green-700/50', label: 'Uncommon'  },
  rare:      { bg: 'bg-blue-900/50',    text: 'text-blue-400',   border: 'border-blue-700/50',  label: 'Rare'      },
  epic:      { bg: 'bg-fixed-purple-900/50',  text: 'text-fixed-purple-400', border: 'border-fixed-purple-700/50',label: 'Epic'      },
  legendary: { bg: 'bg-amber-900/50',   text: 'text-amber-400',  border: 'border-amber-700/50', label: 'Legendary' },
  unreal:    { bg: 'bg-red-900/50',     text: 'text-red-400',    border: 'border-red-700/50',   label: 'Unreal'    },
  legacy:    { bg: 'bg-rose-950/50',    text: 'text-rose-300',   border: 'border-rose-800/50',  label: 'Legacy'    },
}

export function RarityBadge({ rarity, size = 'md', className }: RarityBadgeProps) {
  const style = RARITY_STYLES[rarity.toLowerCase()] ?? RARITY_STYLES.common
  const sizes = { sm: 'px-1.5 py-0.5 text-[10px]', md: 'px-2 py-0.5 text-xs' }

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md border font-medium',
        style.bg, style.text, style.border,
        sizes[size],
        className,
      )}
    >
      {style.label}
    </span>
  )
}
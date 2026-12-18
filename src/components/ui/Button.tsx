import React from 'react'
import { cn } from '../../lib/utils'

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?:  'primary' | 'secondary' | 'ghost' | 'danger' | 'outline'
  size?:     'sm' | 'md' | 'lg'
  loading?:  boolean
  icon?:     React.ReactNode
  iconRight?: React.ReactNode
}

export function Button({
  variant   = 'primary',
  size      = 'md',
  loading   = false,
  icon,
  iconRight,
  className,
  children,
  disabled,
  ...props
}: ButtonProps) {
  const base = [
    'inline-flex items-center justify-center gap-2 font-medium rounded-xl',
    'transition-all duration-200 focus:outline-none focus:ring-2',
    'focus:ring-offset-2 focus:ring-offset-tint-0f0b17',
    'disabled:opacity-50 disabled:cursor-not-allowed select-none',
  ].join(' ')

  const variants = {
    primary:   'bg-purple-500 hover:bg-purple-600 active:bg-purple-700 text-white focus:ring-purple-500 shadow-[0_0_20px_rgb(var(--c-purple-500)/0.25)]',
    secondary: 'bg-slate-700 hover:bg-slate-600 active:bg-slate-500 text-slate-200 focus:ring-slate-500',
    ghost:     'bg-transparent hover:bg-slate-700 active:bg-slate-600 text-slate-300 hover:text-white focus:ring-slate-500',
    danger:    'bg-red-600 hover:bg-red-700 active:bg-red-800 text-white focus:ring-red-500',
    outline:   'bg-transparent border border-slate-600 hover:border-purple-500 hover:text-purple-400 text-slate-300 focus:ring-purple-500',
  }

  const sizes = {
    sm: 'px-3 py-1.5 text-xs',
    md: 'px-4 py-2 text-sm',
    lg: 'px-6 py-3 text-base',
  }

  return (
    <button
      className={cn(base, variants[variant], sizes[size], className)}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? (
        <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
        </svg>
      ) : icon}
      {children}
      {!loading && iconRight}
    </button>
  )
}
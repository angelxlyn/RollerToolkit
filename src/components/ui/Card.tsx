import React from 'react'
import { cn } from '../../lib/utils'

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  hover?:   boolean
  glow?:    boolean
  padding?: 'none' | 'sm' | 'md' | 'lg'
}

export function Card({
  hover   = false,
  glow    = false,
  padding = 'md',
  className,
  children,
  ...props
}: CardProps) {
  const paddings = {
    none: '',
    sm:   'p-4',
    md:   'p-6',
    lg:   'p-8',
  }

  return (
    <div
      className={cn(
        'bg-tint-1a1328 border border-slate-700/50 rounded-2xl',
        'shadow-[0_4px_24px_rgba(0,0,0,0.4)]',
        hover && 'transition-all duration-200 hover:border-slate-600 hover:-translate-y-0.5 hover:shadow-[0_8px_32px_rgba(0,0,0,0.5)]',
        glow  && 'hover:border-purple-500/30 hover:shadow-[0_0_20px_rgb(var(--c-purple-500)/0.1)]',
        paddings[padding],
        className,
      )}
      {...props}
    >
      {children}
    </div>
  )
}

// Sub-components
Card.Header = function CardHeader({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('flex items-center justify-between mb-4', className)} {...props}>
      {children}
    </div>
  )
}

Card.Title = function CardTitle({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3 className={cn('font-display text-lg font-semibold text-white tracking-wide', className)} {...props}>
      {children}
    </h3>
  )
}

Card.Body = function CardBody({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('', className)} {...props}>
      {children}
    </div>
  )
}

Card.Footer = function CardFooter({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('mt-4 pt-4 border-t border-slate-700/50', className)} {...props}>
      {children}
    </div>
  )
}
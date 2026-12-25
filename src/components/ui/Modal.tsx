import React, { useEffect } from 'react'
import { X } from 'lucide-react'
import { cn } from '../../lib/utils'
import { Button } from './Button'

interface ModalProps {
  open:        boolean
  onClose:     () => void
  title?:      string
  size?:       'sm' | 'md' | 'lg' | 'xl' | 'full'
  children:    React.ReactNode
  footer?:     React.ReactNode
  closable?:   boolean
  className?:  string
}

export function Modal({
  open,
  onClose,
  title,
  size     = 'md',
  children,
  footer,
  closable = true,
  className,
}: ModalProps) {
  // Lock body scroll when open
  useEffect(() => {
    if (open) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }
    return () => { document.body.style.overflow = '' }
  }, [open])

  // Close on Escape
  useEffect(() => {
    if (!open || !closable) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open, closable, onClose])

  if (!open) return null

  const sizes = {
    sm:   'max-w-sm',
    md:   'max-w-lg',
    lg:   'max-w-2xl',
    xl:   'max-w-4xl',
    full: 'max-w-[95vw]',
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
        onClick={closable ? onClose : undefined}
      />

      {/* Panel */}
      <div
        className={cn(
          'relative w-full bg-tint-1a1328 border border-slate-700/50 rounded-2xl',
          'shadow-[0_24px_64px_rgba(0,0,0,0.6)] animate-slide-up',
          'max-h-[90dvh] flex flex-col',
          sizes[size],
          className,
        )}
      >
        {/* Header */}
        {(title || closable) && (
          <div className="flex items-center justify-between p-6 border-b border-slate-700/50 shrink-0">
            {title && (
              <h2 className="font-display text-xl font-semibold text-white tracking-wide">
                {title}
              </h2>
            )}
            {closable && (
              <Button
                variant="ghost"
                size="sm"
                onClick={onClose}
                className="ml-auto h-8 w-8 p-0 rounded-lg"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {children}
        </div>

        {/* Footer */}
        {footer && (
          <div className="p-6 border-t border-slate-700/50 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}
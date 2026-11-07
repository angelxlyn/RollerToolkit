import React from 'react'
import { CheckCircle, XCircle, AlertTriangle, Info, X } from 'lucide-react'
import { cn } from '../../lib/utils'
import type { Toast as ToastType } from '../../types'

interface ToastItemProps {
  toast:    ToastType
  onRemove: (id: string) => void
}

const CONFIG = {
  success: { icon: CheckCircle,    bg: 'bg-green-900/90',  border: 'border-green-700/50',  text: 'text-green-400'  },
  error:   { icon: XCircle,        bg: 'bg-red-900/90',    border: 'border-red-700/50',    text: 'text-red-400'    },
  warning: { icon: AlertTriangle,  bg: 'bg-amber-900/90',  border: 'border-amber-700/50',  text: 'text-amber-400'  },
  info:    { icon: Info,           bg: 'bg-blue-900/90',   border: 'border-blue-700/50',   text: 'text-blue-400'   },
}

function ToastItem({ toast, onRemove }: ToastItemProps) {
  const { icon: Icon, bg, border, text } = CONFIG[toast.type]

  return (
    <div
      className={cn(
        'flex items-start gap-3 p-4 rounded-xl border backdrop-blur-sm',
        'shadow-lg animate-slide-up min-w-[280px] max-w-sm',
        bg, border,
      )}
    >
      <Icon className={cn('h-5 w-5 shrink-0 mt-0.5', text)} />
      <p className="flex-1 text-sm text-slate-200 leading-relaxed">{toast.message}</p>
      <button
        onClick={() => onRemove(toast.id)}
        className="text-slate-400 hover:text-white transition-colors shrink-0"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}

interface ToastContainerProps {
  toasts:    ToastType[]
  onRemove:  (id: string) => void
}

export function ToastContainer({ toasts, onRemove }: ToastContainerProps) {
  if (toasts.length === 0) return null

  return (
    <div className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2">
      {toasts.map(toast => (
        <ToastItem key={toast.id} toast={toast} onRemove={onRemove} />
      ))}
    </div>
  )
}
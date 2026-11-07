import { AlertTriangle, RefreshCw } from 'lucide-react'
import { Button } from './Button'
import { cn } from '../../lib/utils'

interface ErrorStateProps {
  title?: string
  message?: string | null
  onRetry?: () => void
  className?: string
}

export function ErrorState({ title = 'Could not load data', message, onRetry, className }: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center text-center gap-3 py-16 px-6',
        'rounded-2xl border border-red-500/20 bg-red-500/5',
        className,
      )}
    >
      <div className="h-12 w-12 rounded-xl bg-red-500/10 flex items-center justify-center">
        <AlertTriangle className="h-6 w-6 text-red-400" />
      </div>
      <div>
        <p className="text-white font-semibold">{title}</p>
        {message && <p className="text-sm text-slate-400 mt-1 max-w-md">{message}</p>}
      </div>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry} icon={<RefreshCw className="h-4 w-4" />}>
          Try again
        </Button>
      )}
    </div>
  )
}

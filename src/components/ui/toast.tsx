import * as React from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, CheckCircle2, Info, Plug, XCircle } from 'lucide-react'
import { cn, uid } from '@/lib/utils'

export type ToastTone = 'default' | 'success' | 'warning' | 'danger' | 'plugin'

interface ToastItem {
  id: string
  title?: string
  message: string
  tone: ToastTone
}

interface ToastContextValue {
  toast: (message: string, opts?: { title?: string; tone?: ToastTone; duration?: number }) => void
}

export const ToastContext = React.createContext<ToastContextValue>({ toast: () => {} })

export function useToast() {
  return React.useContext(ToastContext).toast
}

const icons: Record<ToastTone, React.ReactNode> = {
  default: <Info className="size-4 text-muted-foreground" />,
  success: <CheckCircle2 className="size-4 text-emerald-400" />,
  warning: <AlertTriangle className="size-4 text-amber-400" />,
  danger: <XCircle className="size-4 text-red-400" />,
  plugin: <Plug className="size-4 text-violet-400" />,
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastItem[]>([])
  const timers = React.useRef<Map<string, number>>(new Map())

  const remove = React.useCallback((id: string) => {
    setItems((prev) => prev.filter((t) => t.id !== id))
    const timer = timers.current.get(id)
    if (timer) { window.clearTimeout(timer); timers.current.delete(id) }
  }, [])

  const toast = React.useCallback((message: string, opts?: { title?: string; tone?: ToastTone; duration?: number }) => {
    const id = uid('toast-')
    const item: ToastItem = { id, message, title: opts?.title, tone: opts?.tone ?? 'default' }
    setItems((prev) => [...prev.slice(-3), item])
    const timer = window.setTimeout(() => remove(id), opts?.duration ?? 3200)
    timers.current.set(id, timer)
  }, [remove])

  const value = React.useMemo(() => ({ toast }), [toast])

  return (
    <ToastContext.Provider value={value}>
      {children}
      {typeof document !== 'undefined' && createPortal(
        <div className="pointer-events-none fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-[200] flex flex-col items-center gap-2 px-3 sm:inset-x-auto sm:top-auto sm:right-6 sm:bottom-6 sm:items-end sm:px-0">
          {items.map((t) => (
            <div
              key={t.id}
              role="status"
              className={cn('nova-toast glass-strong pointer-events-auto flex w-fit max-w-[min(92vw,380px)] items-start gap-2.5 rounded-lg border px-3 py-2.5 text-sm shadow-xl')}
            >
              <span className="mt-0.5 shrink-0">{icons[t.tone]}</span>
              <div className="min-w-0">
                {t.title && <div className="text-[13px] font-medium">{t.title}</div>}
                <div className={cn('text-[13px] leading-snug text-foreground/85', t.title && 'mt-0.5 text-muted-foreground')}>{t.message}</div>
              </div>
              <button onClick={() => remove(t.id)} className="ml-1 -mr-0.5 rounded p-0.5 text-muted-foreground transition-colors hover:text-foreground" aria-label="关闭提示">
                <span className="block text-base leading-none">×</span>
              </button>
            </div>
          ))}
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  )
}

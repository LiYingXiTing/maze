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
  clear: () => void
}

export const ToastContext = React.createContext<ToastContextValue>({ toast: () => {}, clear: () => {} })

export function useToast() {
  return React.useContext(ToastContext).toast
}

/** 进入暂停/结算等沉浸式遮罩时清空残留提示，避免提醒压在弹层上 */
export function useClearToasts() {
  return React.useContext(ToastContext).clear
}

const icons: Record<ToastTone, React.ReactNode> = {
  default: <Info className="size-4 text-muted-foreground" />,
  success: <CheckCircle2 className="size-4 text-success" />,
  warning: <AlertTriangle className="size-4 text-warning" />,
  danger: <XCircle className="size-4 text-destructive" />,
  plugin: <Plug className="size-4 text-violet-500 dark:text-violet-300" />,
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

  const clear = React.useCallback(() => {
    for (const timer of timers.current.values()) window.clearTimeout(timer)
    timers.current.clear()
    setItems([])
  }, [])

  const value = React.useMemo(() => ({ toast, clear }), [toast, clear])

  return (
    <ToastContext.Provider value={value}>
      {children}
      {typeof document !== 'undefined' && createPortal(
        <div className="toast-stack pointer-events-none fixed inset-x-0 z-[200] flex flex-col items-center gap-2 px-3">
          {items.map((t) => (
            <div
              key={t.id}
              role="status"
              className="overlay-toast pointer-events-auto flex w-fit max-w-[min(92vw,380px)] items-start gap-2.5 rounded-xl bg-popover px-3.5 py-3 text-sm text-popover-foreground shadow-lg ring-1 ring-foreground/10"
            >
              <span className="mt-0.5 shrink-0">{icons[t.tone]}</span>
              <div className="min-w-0">
                {t.title && <div className="text-[13px] font-medium">{t.title}</div>}
                <div className={cn('text-[13px] leading-snug text-foreground/90', t.title && 'mt-0.5 text-muted-foreground')}>{t.message}</div>
              </div>
              <button
                onClick={() => remove(t.id)}
                className="-my-1.5 -mr-1.5 grid size-10 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-accent active:bg-accent"
                aria-label="关闭提示"
              >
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

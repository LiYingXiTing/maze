import * as React from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from './button'

function useIsMobile() {
  const [mobile, setMobile] = React.useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches)
  React.useEffect(() => {
    const mq = window.matchMedia('(max-width: 640px)')
    const on = () => setMobile(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return mobile
}

function useModalLifecycle(open: boolean, onClose: () => void) {
  React.useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      prev?.focus?.()
    }
  }, [open, onClose])
}

export function Dialog({
  open,
  onClose,
  children,
  className,
  hideClose,
}: {
  open: boolean
  onClose: () => void
  children: React.ReactNode
  className?: string
  hideClose?: boolean
}) {
  useModalLifecycle(open, onClose)
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-[100]">
      <div className="nova-overlay absolute inset-0 bg-black/65 backdrop-blur-[3px]" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        className={cn(
          'nova-dialog flex max-h-[min(88vh,880px)] w-[calc(100vw-1.5rem)] max-w-lg flex-col overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-2xl',
          className,
        )}
      >
        {!hideClose && (
          <button
            onClick={onClose}
            aria-label="关闭"
            className="absolute top-3 right-3 z-10 inline-flex size-7 items-center justify-center rounded-md text-muted-foreground opacity-80 transition-colors hover:bg-accent hover:text-foreground hover:opacity-100 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <X className="size-4" />
          </button>
        )}
        {children}
      </div>
    </div>,
    document.body,
  )
}

export function DialogHeader({ className, children, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('flex flex-col gap-1.5 px-4 pt-4 pb-2 pr-10 sm:px-5 sm:pt-5', className)} {...props}>{children}</div>
}
export function DialogTitle({ className, ...props }: React.ComponentProps<'h2'>) {
  return <h2 className={cn('text-base font-semibold tracking-tight', className)} {...props} />
}
export function DialogDescription({ className, ...props }: React.ComponentProps<'p'>) {
  return <p className={cn('text-sm leading-relaxed text-muted-foreground', className)} {...props} />
}
export function DialogBody({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 py-2 sm:px-5', className)} {...props} />
}
export function DialogFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('flex flex-col-reverse gap-2 border-t bg-muted/35 px-4 py-3 sm:flex-row sm:justify-end sm:px-5', className)} {...props} />
}

export function Sheet({
  open,
  onClose,
  children,
  side = 'auto',
  className,
  title,
  description,
}: {
  open: boolean
  onClose: () => void
  children: React.ReactNode
  side?: 'auto' | 'right' | 'bottom' | 'left'
  className?: string
  title?: React.ReactNode
  description?: React.ReactNode
}) {
  useModalLifecycle(open, onClose)
  const isMobile = useIsMobile()
  if (!open) return null
  const resolved = side === 'auto' ? (isMobile ? 'bottom' : 'right') : side
  return createPortal(
    <div className="fixed inset-0 z-[100]">
      <div className="nova-overlay absolute inset-0 bg-black/60 backdrop-blur-[2px]" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        className={cn(
          'fixed flex flex-col overflow-hidden border bg-popover text-popover-foreground shadow-2xl',
          resolved === 'right' && 'nova-sheet-right top-0 right-0 bottom-0 w-[min(460px,100vw)] border-y-0 border-r-0 sm:rounded-l-xl',
          resolved === 'left' && 'nova-sheet-right top-0 left-0 bottom-0 w-[min(460px,100vw)] border-y-0 border-l-0 sm:rounded-r-xl',
          resolved === 'bottom' && 'nova-sheet-bottom right-0 bottom-0 left-0 max-h-[90dvh] rounded-t-xl border-x-0 border-b-0',
          className,
        )}
      >
        {(title || description) && (
          <div className="flex items-start justify-between gap-3 border-b px-4 py-3.5 pr-12">
            <div className="min-w-0">
              {title && <div className="truncate text-base font-semibold tracking-tight">{title}</div>}
              {description && <div className="mt-1 text-sm text-muted-foreground">{description}</div>}
            </div>
          </div>
        )}
        <button
          onClick={onClose}
          aria-label="关闭"
          className="absolute top-3.5 right-3 inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <X className="size-4" />
        </button>
        {children}
      </div>
    </div>,
    document.body,
  )
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmText = '确认',
  destructive,
}: {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  title: string
  description: React.ReactNode
  confirmText?: string
  destructive?: boolean
}) {
  return (
    <Dialog open={open} onClose={onClose} className="max-w-sm">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <DialogFooter className="mt-3">
        <Button variant="outline" onClick={onClose}>取消</Button>
        <Button
          variant={destructive ? 'destructive' : 'default'}
          onClick={() => { onConfirm(); onClose() }}
        >
          {confirmText}
        </Button>
      </DialogFooter>
    </Dialog>
  )
}

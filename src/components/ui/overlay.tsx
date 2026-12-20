import * as React from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from './button'

/** 横屏手机：弹层从右侧滑出，比底部抽屉更省纵向空间 */
function useLandscape() {
  const q = '(orientation: landscape) and (max-height: 560px)'
  const [v, setV] = React.useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches)
  React.useEffect(() => {
    const mq = window.matchMedia(q)
    const on = () => setV(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return v
}

function useModalLifecycle(open: boolean, onClose: () => void) {
  // onClose 常是内联函数：用 ref 保存最新回调，避免弹层内容每次更新都重跑 effect、把焦点还回触发按钮
  const closeRef = React.useRef(onClose)
  closeRef.current = onClose
  React.useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        closeRef.current()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      // 仅当焦点还在弹层内/已落到 body 时才归还，避免抢走其他弹层或新控件的焦点
      if (!document.activeElement || document.activeElement === document.body) prev?.focus?.()
    }
  }, [open])
  // 有弹层时让全局提示避开底部弹层/按钮区：Toast 自动移到左上角
  React.useEffect(() => {
    if (!open) return
    const body = document.body
    const count = Number(body.dataset.modalCount || 0)
    body.dataset.modalCount = String(count + 1)
    body.classList.add('modal-open')
    return () => {
      const left = Math.max(0, Number(body.dataset.modalCount || 1) - 1)
      body.dataset.modalCount = String(left)
      if (left === 0) body.classList.remove('modal-open')
    }
  }, [open])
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
      <div className="overlay-backdrop absolute inset-0 bg-[#050609]/80 backdrop-blur-[2px]" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        className={cn(
          'overlay-card fixed top-1/2 left-1/2 flex max-h-[min(90dvh,900px)] w-[calc(100vw-1.25rem)] max-w-[520px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden',
          'rounded-[4px] border border-border bg-popover text-popover-foreground shadow-[0_30px_80px_-20px_rgba(0,0,0,0.9)]',
          className,
        )}
      >
        {!hideClose && (
          <button
            onClick={onClose}
            aria-label="关闭"
            className="press absolute top-2.5 right-2.5 z-10 inline-flex size-9 items-center justify-center rounded-[3px] text-muted-foreground active:bg-accent"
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
  return <div className={cn('flex flex-col gap-1.5 px-4 pt-4 pr-12 pb-2', className)} {...props}>{children}</div>
}
export function DialogTitle({ className, ...props }: React.ComponentProps<'h2'>) {
  return <h2 className={cn('text-[17px] font-semibold', className)} {...props} />
}
export function DialogDescription({ className, ...props }: React.ComponentProps<'p'>) {
  return <p className={cn('text-[13px] leading-relaxed text-muted-foreground', className)} {...props} />
}
export function DialogBody({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('scrollbar-none min-h-0 flex-1 overflow-y-auto px-4 py-2', className)} {...props} />
}
export function DialogFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      className={cn('flex flex-col-reverse gap-2 border-t border-border px-4 py-3 sm:flex-row sm:justify-end', className)}
      {...props}
    />
  )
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
  const landscape = useLandscape()
  if (!open) return null
  const resolved = side === 'auto' ? (landscape ? 'right' : 'bottom') : side
  return createPortal(
    <div className="fixed inset-0 z-[100]">
      <div className="overlay-backdrop absolute inset-0 bg-[#050609]/78 backdrop-blur-[2px]" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        className={cn(
          'fixed flex flex-col overflow-hidden border-border bg-popover text-popover-foreground',
          resolved === 'right' && 'overlay-sheet-right top-0 right-0 bottom-0 w-[min(440px,100vw)] border-l',
          resolved === 'left' && 'overlay-sheet-right top-0 left-0 bottom-0 w-[min(440px,100vw)] border-r',
          resolved === 'bottom' && 'overlay-sheet-up right-0 bottom-0 left-0 max-h-[88dvh] rounded-t-[6px] border-t',
          className,
        )}
      >
        {(title || description) && (
          <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3 pr-12">
            <div className="min-w-0">
              {title && <div className="truncate text-[15px] font-semibold">{title}</div>}
              {description && <div className="mt-0.5 text-[12px] text-muted-foreground">{description}</div>}
            </div>
          </div>
        )}
        <button
          onClick={onClose}
          aria-label="关闭"
          className="press absolute top-2.5 right-2 inline-flex size-9 items-center justify-center rounded-[3px] text-muted-foreground active:bg-accent"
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
    <Dialog open={open} onClose={onClose} className="max-w-[380px]">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <DialogFooter className="mt-1 border-t-0 bg-transparent">
        <Button variant="outline" onClick={onClose}>取消</Button>
        <Button variant={destructive ? 'destructive' : 'default'} onClick={() => { onConfirm(); onClose() }}>
          {confirmText}
        </Button>
      </DialogFooter>
    </Dialog>
  )
}

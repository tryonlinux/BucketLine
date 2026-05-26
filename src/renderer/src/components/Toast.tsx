import { useEffect } from 'react'
import { create } from 'zustand'

interface ToastItem {
  id: number
  message: string
  type: 'error' | 'success'
}

interface ToastStore {
  toasts: ToastItem[]
  show: (message: string, type?: ToastItem['type']) => void
  dismiss: (id: number) => void
}

let nextId = 1

export const useToastStore = create<ToastStore>((set) => ({
  toasts: [],
  show: (message, type = 'error') => {
    const id = nextId++
    set((s) => ({ toasts: [...s.toasts, { id, message, type }] }))
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 4000)
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}))

export function toast(message: string, type: ToastItem['type'] = 'error') {
  useToastStore.getState().show(message, type)
}

export function Toaster() {
  const { toasts, dismiss } = useToastStore()

  return (
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 z-[9999] pointer-events-none">
      {toasts.map((t) => (
        <ToastItem key={t.id} toast={t} onDismiss={() => dismiss(t.id)} />
      ))}
    </div>
  )
}

function ToastItem({ toast: t, onDismiss }: { toast: ToastItem; onDismiss: () => void }) {
  useEffect(() => {
    return () => {}
  }, [])

  return (
    <div
      className={`flex items-center gap-3 px-4 py-2.5 rounded-lg shadow-xl shadow-black/40 text-[13px] pointer-events-auto cursor-default select-none border ${
        t.type === 'error'
          ? 'bg-gray-900 border-red-500/30 text-red-300'
          : 'bg-gray-900 border-green-500/30 text-green-300'
      }`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
          t.type === 'error' ? 'bg-red-400' : 'bg-green-400'
        }`}
      />
      {t.message}
      <button
        onClick={onDismiss}
        className="text-gray-600 hover:text-gray-400 ml-1 leading-none"
      >
        ×
      </button>
    </div>
  )
}

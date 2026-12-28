import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import ReactMarkdown from 'react-markdown'

// Keep only absolute web URLs in issue markdown. react-markdown's default keeps
// protocol-less URLs like `//host/share/x.exe`, which resolve to file:// in the
// packaged app and could open local files or leak Windows credentials via SMB.
function webUrlOnly(url: string): string {
  try {
    const { protocol } = new URL(url)
    return protocol === 'https:' || protocol === 'http:' ? url : ''
  } catch {
    return ''
  }
}

interface Props {
  issueId: string
  anchorEl: HTMLElement
  onClose: () => void
}

export function IssueDescription({ issueId, anchorEl, onClose }: Props) {
  const [description, setDescription] = useState<string | null | undefined>(undefined)
  const popoverRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ top: 0, left: 0 })

  // Fetch description on mount
  useEffect(() => {
    let cancelled = false
    window.linear.getIssueDescription(issueId).then((res) => {
      if (!cancelled) setDescription(res.data?.description ?? null)
    })
    return () => { cancelled = true }
  }, [issueId])

  // Close on click-outside or Escape
  useEffect(() => {
    function onMouseDown(e: MouseEvent) {
      if (
        popoverRef.current && !popoverRef.current.contains(e.target as Node) &&
        !anchorEl.contains(e.target as Node)
      ) onClose()
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', onMouseDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onMouseDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [anchorEl, onClose])

  // Position relative to anchor, clamped to viewport
  useEffect(() => {
    const rect = anchorEl.getBoundingClientRect()
    const popoverW = 360
    const popoverMaxH = 480
    const left = Math.min(rect.right + 8, window.innerWidth - popoverW - 8)
    const top = Math.min(rect.top, window.innerHeight - popoverMaxH - 8)
    setPos({ top: Math.max(8, top), left: Math.max(8, left) })
  }, [anchorEl])

  return createPortal(
    <div
      ref={popoverRef}
      className="fixed z-[99998] w-[360px] max-h-[480px] bg-gray-900 border border-gray-700 rounded-xl shadow-2xl shadow-black/60 flex flex-col overflow-hidden"
      style={{ top: pos.top, left: pos.left }}
    >
      <div className="flex-1 overflow-y-auto p-4 text-[13px] text-gray-300 leading-relaxed">
        {description === undefined ? (
          <div className="flex items-center justify-center py-8">
            <div className="w-4 h-4 border-2 border-accent-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : description === null || description.trim() === '' ? (
          <p className="text-gray-600 text-center py-4 text-[12px]">No description</p>
        ) : (
          <ReactMarkdown
            urlTransform={webUrlOnly}
            components={{
              h1: ({ children }) => <h1 className="text-base font-semibold text-gray-100 mb-2 mt-3 first:mt-0">{children}</h1>,
              h2: ({ children }) => <h2 className="text-[13px] font-semibold text-gray-200 mb-1.5 mt-3 first:mt-0">{children}</h2>,
              h3: ({ children }) => <h3 className="text-[13px] font-medium text-gray-300 mb-1 mt-2 first:mt-0">{children}</h3>,
              p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
              ul: ({ children }) => <ul className="list-disc list-inside mb-2 space-y-0.5">{children}</ul>,
              ol: ({ children }) => <ol className="list-decimal list-inside mb-2 space-y-0.5">{children}</ol>,
              li: ({ children }) => <li className="text-gray-400">{children}</li>,
              code: ({ children, className }) => {
                const isBlock = className?.includes('language-')
                return isBlock ? (
                  <code className="block bg-gray-800 rounded-lg p-3 text-[12px] font-mono text-gray-300 mb-2 overflow-x-auto">{children}</code>
                ) : (
                  <code className="bg-gray-800 rounded px-1 py-0.5 text-[12px] font-mono text-accent-300">{children}</code>
                )
              },
              blockquote: ({ children }) => (
                <blockquote className="border-l-2 border-gray-600 pl-3 text-gray-500 mb-2">{children}</blockquote>
              ),
              a: ({ href, children }) => (
                <a
                  href={href || undefined}
                  onClick={(e) => { e.preventDefault(); if (href) window.linear.openExternal(href) }}
                  onAuxClick={(e) => e.preventDefault()}
                  className="text-accent-400 hover:text-accent-300 underline cursor-pointer"
                >
                  {children}
                </a>
              ),
              hr: () => <hr className="border-gray-800 my-3" />,
              strong: ({ children }) => <strong className="text-gray-100 font-semibold">{children}</strong>,
            }}
          >
            {description}
          </ReactMarkdown>
        )}
      </div>
    </div>,
    document.body
  )
}

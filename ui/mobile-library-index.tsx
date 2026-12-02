'use client'

import type { ReactNode } from 'react'

export function MobileLibraryIndex({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details
      className="index-mobile"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && event.currentTarget.open) {
          event.currentTarget.open = false
          event.currentTarget.querySelector('summary')?.focus()
        }
      }}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
        const link = event.target instanceof Element && event.target.closest('a')
        if (!link || !link.hash || link.pathname !== location.pathname || link.search !== location.search) return
        const target = document.getElementById(link.hash.slice(1))
        if (!target) return
        event.currentTarget.open = false
        target.tabIndex = -1
        target.focus({ preventScroll: true })
      }}
    >
      <summary>{title}</summary>
      {children}
    </details>
  )
}

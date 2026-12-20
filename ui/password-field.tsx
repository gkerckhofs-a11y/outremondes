'use client'

import { useEffect, useId, useRef, useState, type InputHTMLAttributes } from 'react'

export function PasswordField({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [visible, setVisible] = useState(false)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    setReady(true)
    const form = input.current?.form
    const hide = () => setVisible(false)
    form?.addEventListener('submit', hide)
    form?.addEventListener('reset', hide)
    window.addEventListener('pagehide', hide)
    return () => {
      form?.removeEventListener('submit', hide)
      form?.removeEventListener('reset', hide)
      window.removeEventListener('pagehide', hide)
    }
  }, [])

  const action = visible ? 'Masquer' : 'Afficher'
  return (
    <div style={{ minWidth: 0 }}>
      <label htmlFor={id}>{label}</label>
      <div style={{ display: 'flex', alignItems: 'stretch', gap: 6, marginTop: 5 }}>
        <input {...props} id={id} ref={input} type={visible ? 'text' : 'password'}
          autoCapitalize="none" autoCorrect="off" spellCheck={false}
          style={{ flex: 1, minWidth: 0, margin: 0 }} />
        {ready && <button type="button" aria-controls={id} aria-label={action + ' le mot de passe'}
          style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5,
            minHeight: 44, width: 'auto', padding: '0 10px', margin: 0, fontSize: 14,
            background: '#14283d', color: '#fff2d6', border: '1px solid #b89a65', borderRadius: 6, cursor: 'pointer' }}
          onClick={() => setVisible(v => !v)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M2 12Q12 -3 22 12Q12 27 2 12Z" />
            <circle cx="12" cy="12" r="3" />
            {visible && <path d="M3 3L21 21" />}
          </svg>
          {action}
        </button>}
      </div>
    </div>
  )
}

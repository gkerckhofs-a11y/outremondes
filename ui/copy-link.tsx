'use client'

import { useEffect, useRef, useState } from 'react'

export function CopyLink({ href, label = 'Copier le lien' }: { href: string; label?: string }) {
  const [message,setMessage] = useState('')
  const [manualUrl,setManualUrl] = useState('')
  const [copying,setCopying] = useState(false)
  const manualInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!manualUrl) return
    manualInput.current?.focus()
    manualInput.current?.select()
  },[manualUrl])

  async function copy() {
    const url = new URL(href, window.location.origin).href
    setCopying(true)
    setMessage('')
    setManualUrl('')
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard_unavailable')
      await navigator.clipboard.writeText(url)
      setMessage('Lien copié.')
    } catch {
      setManualUrl(url)
      setMessage('Copie automatique indisponible. Copiez le lien ci-dessous manuellement.')
    } finally {
      setCopying(false)
    }
  }

  return <div>
    <div className="actions">
      <button type="button" className="button secondary" onClick={copy} disabled={copying}>{label}</button>
      <span role="status">{message}</span>
    </div>
    {manualUrl && <label>Lien à copier manuellement
      <input ref={manualInput} style={{width:'100%'}} readOnly value={manualUrl}
        onFocus={event => event.currentTarget.select()}/>
    </label>}
  </div>
}

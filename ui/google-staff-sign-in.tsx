'use client'

import { useState, type FormEvent } from 'react'
import type { FirebaseOptions } from 'firebase/app'

export function GoogleStaffSignIn({ config, suite }: { config: FirebaseOptions; suite: string }) {
  const [credential, setCredential] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function connect() {
    setBusy(true)
    setError('')
    try {
      const [{ getApps, initializeApp }, {
        initializeAuth, getAuth, inMemoryPersistence, browserPopupRedirectResolver,
        GoogleAuthProvider, signInWithPopup, signOut,
      }] = await Promise.all([import('firebase/app'), import('firebase/auth')])
      const app = getApps().find(item => item.name === 'outreciel-google')
      const auth = app ? getAuth(app) : initializeAuth(initializeApp(config, 'outreciel-google'), {
        persistence: inMemoryPersistence,
        popupRedirectResolver: browserPopupRedirectResolver,
      })
      const provider = new GoogleAuthProvider()
      provider.setCustomParameters({ prompt: 'select_account' })
      const { user } = await signInWithPopup(auth, provider)
      try {
        setCredential(await user.getIdToken())
      } finally {
        await signOut(auth)
      }
    } catch {
      setError('La connexion Google n’a pas abouti. Réessayez ou utilisez le formulaire ci-dessous.')
    } finally {
      setBusy(false)
    }
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/action/connexion-google', {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: new URLSearchParams({ credential, code, suite, retour: '/connexion' }),
      })
      const result = await response.json() as { ok: boolean; destination?: string; message?: string; code?: string }
      if (response.ok && result.ok && result.destination) {
        window.location.assign(result.destination)
        return
      }
      if (result.code !== 'second_facteur') setCredential('')
      setCode('')
      setError(result.message || 'La connexion n’a pas abouti. Réessayez.')
    } catch {
      setError('La connexion n’a pas abouti. Réessayez.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      {credential ? (
        <form className="form" onSubmit={confirm}>
          <label>
            Code à six chiffres de votre application d’authentification
            <input autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required
              value={code} onChange={event => setCode(event.target.value)} />
          </label>
          <div className="actions">
            <button type="submit" className="button" disabled={busy}>Accéder à la régie</button>
            <button type="button" className="button secondary" disabled={busy}
              onClick={() => { setCredential(''); setCode(''); setError('') }}>
              Changer de compte Google
            </button>
          </div>
        </form>
      ) : (
        <div className="actions">
          <button type="button" className="button secondary" onClick={connect} disabled={busy}>
            {busy ? 'Ouverture de Google…' : 'Continuer avec Google'}
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}

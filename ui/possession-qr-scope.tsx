'use client'

import { useState } from 'react'

export function QrScope({ initial, displayProfile, initialProfile }: { initial: string; displayProfile: boolean; initialProfile: boolean }) {
  const [scope, setScope] = useState(initial)
  return (
    <>
      <label>Public du QR
        <select name="portée" value={scope} onChange={event => setScope(event.target.value)}>
          <option value="privé">Moi uniquement</option>
          <option value="joueurs">Personnages actifs</option>
          <option value="public">Tout lecteur</option>
        </select>
      </label>
      {displayProfile && scope === 'public' && <label className="pro-check">
        <input type="checkbox" name="profil" value="oui" defaultChecked={initialProfile} /> Exposer aussi sur ma fiche publique
      </label>}
    </>
  )
}

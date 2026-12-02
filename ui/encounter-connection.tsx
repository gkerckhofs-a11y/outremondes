'use client'
import { useEffect, useState } from 'react'
export function Connection() {
  const [online, setOnline] = useState(true)
  useEffect(() => {
    const change = () => setOnline(navigator.onLine)
    change()
    window.addEventListener('online', change)
    window.addEventListener('offline', change)
    return () => {
      window.removeEventListener('online', change)
      window.removeEventListener('offline', change)
    }
  }, [])
  return online ? null : (
    <p className="notice no-print" role="status">
      Connexion interrompue. Continuez avec les fiches papier. Attendez la confirmation du greffe avant
      de compter un résultat.
    </p>
  )
}

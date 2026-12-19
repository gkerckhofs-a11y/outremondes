'use client'
import { useState, type ChangeEvent } from 'react'
export function Scan() {
  const [msg, setMsg] = useState('')
  async function decode(ev: ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0]
    if (!file) return
    let img: ImageBitmap | undefined
    try {
      img = await createImageBitmap(file)
      const scale = Math.min(1, 1800 / Math.max(img.width, img.height)),
        canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(img.width * scale))
      canvas.height = Math.max(1, Math.round(img.height * scale))
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) throw Error()
      context.drawImage(img, 0, 0, canvas.width, canvas.height)
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
      const read = (await import('jsqr')).default(pixels.data, pixels.width, pixels.height)
      if (!read) throw Error()
      const url = new URL(read.data, location.origin)
      const code = url.searchParams.get('code') || ''
      const seal = url.searchParams.get('sceau') || ''
      if (url.origin === location.origin && url.pathname === '/jeu/indice' && /^[a-f0-9-]{36}$/i.test(code)) {
        location.assign('/jeu/indice?code=' + code)
        return
      }
      if (
        url.origin !== location.origin ||
        url.pathname !== '/jeu/rencontres' ||
        !(/^[a-f0-9]{10}$/i.test(code) || /^[A-Za-z0-9_-]{32}$/.test(seal))
      )
        throw Error()
      location.assign(code ? '/jeu/rencontres?code=' + code.toUpperCase() : '/jeu/rencontres?sceau=' + seal)
    } catch {
      setMsg('Lecture impossible. Vérifiez le QR ou saisissez le code du support.')
    } finally {
      img?.close()
      ev.target.value = ''
    }
  }
  return (
    <section className="panel no-print">
      <h2>Lire un indice</h2>
      <form action="/jeu/rencontres" method="get" className="form">
        <label>
          Code du support
          <input
            name="code"
            maxLength={10}
            minLength={10}
            required
            autoCapitalize="characters"
            spellCheck={false}
            autoComplete="off"
          />
        </label>
        <button className="button">Lire le code</button>
      </form>
      <details className="record">
        <summary>Photographier un support ou un sceau de présence</summary>
        <label>
          Photo du support
          <input type="file" accept="image/*" capture="environment" onChange={decode} />
        </label>
        <p>
          La photo est lue sur votre appareil. Vous pouvez aussi ouvrir le lien avec l’appareil photo du
          téléphone.
        </p>
        <p role="status">{msg}</p>
      </details>
    </section>
  )
}

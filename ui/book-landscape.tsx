'use client'

import type { ImgHTMLAttributes } from 'react'

export function BookLandscape({ planet, ...props }: ImgHTMLAttributes<HTMLImageElement> & { planet: string }) {
  // Earlier pilot editions have an approved orbital plate at this address.
  const orbit = '/planche/p/' + encodeURIComponent(planet)
  return <img {...props} onError={event => {
    const image = event.currentTarget
    if (image.getAttribute('src') === orbit) return
    image.alt = 'Planche orbitale · ' + (props.alt ?? planet).replace(/^Paysage de /, '')
    image.src = orbit
  }} />
}

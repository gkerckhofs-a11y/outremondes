const outrecielOrigins = [
  'https://outreciel.be',
  'https://www.outreciel.be',
  'https://outreciel-lot1--outreciel-4dd0d.europe-west4.hosted.app',
]

export function samePortalOrigin(origin: string, candidate: string | null) {
  return origin === candidate || Boolean(candidate && outrecielOrigins.includes(origin) && outrecielOrigins.includes(candidate))
}

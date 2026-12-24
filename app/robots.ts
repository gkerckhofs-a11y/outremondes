import type { MetadataRoute } from 'next'

export default function robots(): MetadataRoute.Robots {
  if (process.env.OUTRECIEL_PLAY_REVIEW_MODE === '1') return {rules:{userAgent:'*',disallow:'/'}}
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/jeu', '/compte', '/regie', '/carte', '/institutions', '/bibliotheque', '/regles', '/gazette',
        '/actualite', '/casting', '/rencontres', '/personnages', '/maisons/*/lignage', '/api', '/illustrations', '/media'],
    },
  }
}

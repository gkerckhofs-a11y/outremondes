import type { MetadataRoute } from 'next'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/jeu', '/compte', '/regie', '/carte', '/institutions', '/bibliotheque', '/regles', '/gazette',
        '/actualite', '/casting', '/rencontres', '/personnages', '/maisons/*/lignage', '/api', '/illustrations', '/media'],
    },
  }
}

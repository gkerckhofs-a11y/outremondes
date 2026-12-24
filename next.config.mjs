const config = {
  poweredByHeader: false,
  env: { OUTRECIEL_FIREBASE_WEB_CONFIG: process.env.OUTRECIEL_PLAY_REVIEW_MODE === '1' ? '' : process.env.FIREBASE_WEBAPP_CONFIG ?? '' },
  outputFileTracingIncludes: { '/*': ['./public/art/armorial/*.svg', './data/atlas/*.pack'] },
  serverExternalPackages: ['pg', 'nodemailer', 'sharp', 'firebase-admin'],
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Referrer-Policy', value: 'strict-origin' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
    ]
  },
}
export default config

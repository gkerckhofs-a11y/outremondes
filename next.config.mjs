const config = {
  poweredByHeader: false,
  outputFileTracingIncludes: { '/*': ['./public/art/armorial/*.svg', './data/atlas/*.pack'] },
  serverExternalPackages: ['pg', 'nodemailer', 'sharp'],
  async redirects() {
    return [{ source: '/decouvrir', destination: '/', permanent: true }]
  },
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

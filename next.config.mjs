/** @type {import('next').NextConfig} */
const nextConfig = {
  // Type errors must fail the build — never ship code that doesn't type-check.
  typescript: {
    ignoreBuildErrors: false,
  },
  // Cache Components: `'use cache'` + cacheTag/cacheLife for the menu and branches.
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    // Food cutouts are pre-encoded as transparent WebP under /public/food.
    unoptimized: true,
  },
  // Native/Node-only packages stay external to the server bundle.
  serverExternalPackages: ['mysql2', 'nodemailer'],
  // Allow both localhost and 127.0.0.1 while developing locally.
  allowedDevOrigins: ['localhost', '127.0.0.1'],
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
    ]
  },
}

export default nextConfig

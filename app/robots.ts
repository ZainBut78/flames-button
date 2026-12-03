import type { MetadataRoute } from 'next'

export default function robots(): MetadataRoute.Robots {
  const base = (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '')
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/api/', '/admin', '/account', '/checkout', '/track/', '/sign-in', '/sign-up', '/forgot-password', '/reset-password'] }],
    sitemap: `${base}/sitemap.xml`,
  }
}

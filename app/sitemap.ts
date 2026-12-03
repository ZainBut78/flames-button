import type { MetadataRoute } from 'next'

export default function sitemap(): MetadataRoute.Sitemap {
  const base = (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '')
  const pages: [string, MetadataRoute.Sitemap[number]['changeFrequency'], number][] = [
    ['/', 'daily', 1],
    ['/about', 'monthly', 0.6],
    ['/reviews', 'weekly', 0.6],
    ['/policies', 'yearly', 0.3],
  ]
  return pages.map(([path, changeFrequency, priority]) => ({ url: `${base}${path}`, changeFrequency, priority }))
}

import { withPayload } from '@payloadcms/next/withPayload'

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Signed page and asset queries are short-lived capabilities.
  logging: { incomingRequests: { ignore: [/[?&]preview=/i, /^\/api\/site-preview\//] } },
  // Only live ordinary-page aliases carry this server-generated marker.
  async rewrites() {
    return {
      beforeFiles: [{
        source: '/sites/:slug/:path+',
        has: [{ type: 'header', key: 'x-hy-page-redirect', value: '30[12] /sites/.+' }],
        destination: '/api/page-redirect',
      }],
    }
  },
  images: {
    unoptimized: true,
  },
}

const payloadConfig = withPayload(nextConfig)

export default {
  ...payloadConfig,
  async headers() {
    // Only the admin needs the visitor's colour scheme before first paint.
    // A global Critical-CH makes Chromium restart the first public navigation.
    const rules = await payloadConfig.headers()
    return rules.flatMap(rule => {
      if (rule.source !== '/:path*') return [rule]
      const hints = rule.headers.filter(h => h.value === 'Sec-CH-Prefers-Color-Scheme' &&
        ['Accept-CH', 'Critical-CH', 'Vary'].includes(h.key))
      if (!hints.length) return [rule]
      const shared = rule.headers.filter(h => !hints.includes(h))
      return [
        ...(shared.length ? [{ ...rule, headers: shared }] : []),
        { ...rule, source: '/admin/:path*', headers: hints },
      ]
    })
  },
}

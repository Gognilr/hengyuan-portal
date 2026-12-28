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

export default withPayload(nextConfig)

import { withPayload } from '@payloadcms/next/withPayload'

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Signed page and asset queries are short-lived capabilities.
  logging: { incomingRequests: { ignore: [/[?&]preview=/i, /^\/api\/site-preview\//] } },
  images: {
    unoptimized: true,
  },
}

export default withPayload(nextConfig)

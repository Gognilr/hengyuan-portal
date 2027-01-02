import { headers } from 'next/headers'
import { getPayload } from 'payload'
import { StudioDashboard } from '@/components/admin/PlatformDashboard'
import type { Metadata } from 'next'

import config from '@payload-config'
import { RootPage, generatePageMetadata } from '@payloadcms/next/views'
import { importMap } from '../importMap'

type Args = {
  params: Promise<{
    segments: string[]
  }>
  searchParams: Promise<{
    [key: string]: string | string[]
  }>
}

export const generateMetadata = ({ params, searchParams }: Args): Promise<Metadata> =>
  generatePageMetadata({ config, params, searchParams })

const Page = async ({ params, searchParams }: Args) => {
  // Keep login, unassigned native routes and all collection views under Payload.
  if (process.env.PORTAL_BUILDER_V1 === '1' && !(await params).segments?.length) {
    const payload = await getPayload({ config, importMap })
    const { user, permissions } = await payload.auth({ headers: await headers() })
    if (user && permissions.canAccessAdmin) {
      const studio = await StudioDashboard({ payload, user, searchParams: await searchParams })
      if (studio) return studio
    }
  }
  return RootPage({ config, params, searchParams, importMap })
}

export default Page

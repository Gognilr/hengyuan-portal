import { getPayload } from 'payload'
import config from '@payload-config'
import { downloadShared } from '@/lib/builder/sharing-public'

export const dynamic = 'force-dynamic'
export async function GET(req:Request, {params}:{params:Promise<{id:string}>}) {
  return downloadShared(await getPayload({config}),new URL(req.url).searchParams,(await params).id)
}

import { libraryRequest } from '@/lib/builder/library-request'

export const dynamic = 'force-dynamic'
export function POST(req:Request, context:{ params:Promise<{siteId:string}> }) {
  return libraryRequest(req,context,'documents')
}

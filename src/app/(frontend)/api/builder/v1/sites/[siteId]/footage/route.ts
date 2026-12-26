import { libraryRequest } from '@/lib/builder/library-request'

export const dynamic = 'force-dynamic'
function handle(req:Request, context:{ params:Promise<{siteId:string}> }) {
  return libraryRequest(req,context,'footage')
}
export { handle as GET, handle as POST }

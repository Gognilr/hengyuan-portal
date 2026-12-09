import {downloadOriginal} from '@/lib/trust/download'
export const dynamic = 'force-dynamic'
export async function GET(req:Request, {params}:{params:Promise<{id:string}>}) {
  return downloadOriginal(req,'ir-reports',(await params).id)
}

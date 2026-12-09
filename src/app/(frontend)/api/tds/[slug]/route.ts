import {downloadOriginal} from '@/lib/trust/download'
export const dynamic = 'force-dynamic'
export async function GET(req:Request, {params}:{params:Promise<{slug:string}>}) {
  return downloadOriginal(req,'products',(await params).slug)
}

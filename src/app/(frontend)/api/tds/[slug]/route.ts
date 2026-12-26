import {downloadOriginal} from '@/lib/trust/download'
import {unavailable} from '@/lib/trust/original-response'
export const dynamic = 'force-dynamic'
export async function GET(req:Request, {params}:{params:Promise<{slug:string}>}) {
  // The legacy attestation never contains a delivery-form grant.
  const query = new URL(req.url).searchParams
  if (query.has('form') || query.has('formKey')) return unavailable()
  return downloadOriginal(req,'products',(await params).slug)
}

import { privateHeaders } from '@/access/receipt'
import { signedOriginal } from '@/lib/site/signed-preview'

export const dynamic = 'force-dynamic'

const headers = { ...privateHeaders, 'X-Content-Type-Options':'nosniff',
  'Cross-Origin-Resource-Policy':'same-origin', 'X-Robots-Tag':'noindex, nofollow' }

export async function GET(request:Request, {params}:{params:Promise<{id:string}>}) {
  const {id} = await params
  const query = new URL(request.url).searchParams
  const token = query.size === 1 && query.get('grant')
  const file = token && /^[1-9]\d*$/.test(id) && await signedOriginal(token,Number(id))
  if (!file) return new Response(null,{status:404,headers})
  return new Response(new Uint8Array(file.bytes),{headers:{ ...headers,'Content-Type':file.type }})
}

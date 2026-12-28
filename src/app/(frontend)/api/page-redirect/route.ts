// Page navigation helpers emit 307/308. A route response keeps both the
// configured status and a host-relative Location, including behind a proxy.
export function GET(request: Request) {
  const headers = { 'Cache-Control':'private, no-store', 'Referrer-Policy':'no-referrer' }
  const rule = /^(301|302) (\/sites\/[^\s]+)$/.exec(request.headers.get('x-hy-page-redirect') ?? '')
  if (!rule) return new Response(null,{status:404,headers})
  return new Response(null,{status:Number(rule[1]),headers:{...headers,Location:rule[2]}})
}

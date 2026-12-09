/** Public origin is deployment configuration, never derived from a client Host or forwarding header.
 * Read at request time: preview builds and production start may have different host bindings. */
export function portalPublicOrigin():string {
  const raw:unknown=Reflect.get(process.env,'NEXT_PUBLIC_APP_URL')
  if(typeof raw!=='string'||!raw)throw Error('PORTAL_SITEMAP_ORIGIN_REQUIRED')
  const u=new URL(raw)
  const localHttp=u.protocol==='http:'&&process.env.PORTAL_PROFILE!=='production'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)
  if((u.protocol!=='https:'&&!localHttp)||u.username||u.password||u.search||u.hash||u.pathname!=='/')throw Error('PORTAL_SITEMAP_ORIGIN_INVALID')
  return u.origin
}

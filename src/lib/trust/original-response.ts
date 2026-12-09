import { constants } from 'node:fs'
import { open } from 'node:fs/promises'
import { basename,join } from 'node:path'
import { createHash } from 'node:crypto'
import { hasOriginal,relId } from './records'

export const unavailable = () => new Response('Approved original unavailable / 暂无可下载的核准原件', {status:404,headers:{'Cache-Control':'no-store'}})
export async function serveOriginal(row:any, relation:any, media:any, siteId:string|number, dir:string) {
  const a=row?.originalApproval
  if (!hasOriginal(a) || relId(relation)!==a.mediaId || media?.id!==a.mediaId ||
      relId(media.site)!==siteId || media.visibility!=='private' || media.purpose!=='editorial' || media.mimeType!=='application/pdf' ||
      !media.filename || basename(media.filename)!==media.filename || /[\\/\x00-\x1f]/.test(media.filename)) return unavailable()
  try {
    const f=await open(join(dir, media.filename), constants.O_RDONLY|constants.O_NOFOLLOW)
    try {
      const st=await f.stat()
      if(!st.isFile() || st.size<5 || st.size>32*1024*1024) return unavailable()
      const buf=Buffer.alloc(st.size)
      let pos=0
      while(pos<buf.length) { const {bytesRead}=await f.read(buf,pos,buf.length-pos,pos); if(!bytesRead) return unavailable(); pos+=bytesRead }
      if ((await f.stat()).size!==buf.length || buf.subarray(0,5).toString('ascii')!=='%PDF-' ||
          createHash('sha256').update(buf).digest('hex')!==a.sha256.toLowerCase()) return unavailable()
      return new Response(new Uint8Array(buf), {headers:{'Content-Type':'application/pdf','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(media.filename),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
    } finally {await f.close()}
  } catch (e) { if (['ENOENT','ELOOP','EISDIR'].includes((e as NodeJS.ErrnoException).code||'')) return unavailable(); throw e }
}

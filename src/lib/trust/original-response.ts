import { hasAsciiControl } from '../ascii-controls'
import { constants } from 'node:fs'
import { lstat, open } from 'node:fs/promises'
import { basename,join } from 'node:path'
import { createHash } from 'node:crypto'
import { hasOriginal,relId } from './records'

export const unavailable = () => new Response('Approved original unavailable / 暂无可下载的核准原件', {status:404,headers:{'Cache-Control':'no-store'}})

export async function readOriginalBytes(dir:string, filename:unknown) {
  if (typeof filename !== 'string' || !filename || filename.startsWith('.') || basename(filename)!==filename ||
      /[\\/:]/.test(filename) || hasAsciiControl(filename, 'DEL')) return
  try {
    const path = join(dir,filename)
    const info = await lstat(path)
    if (!info.isFile() || info.isSymbolicLink()) return
    const f=await open(path, constants.O_RDONLY|constants.O_NOFOLLOW)
    try {
      const st=await f.stat()
      if(!st.isFile() || st.size<5 || st.size>32*1024*1024 || st.ino !== info.ino || st.dev !== info.dev) return
      const buf=Buffer.alloc(st.size)
      let pos=0
      while(pos<buf.length) { const {bytesRead}=await f.read(buf,pos,buf.length-pos,pos); if(!bytesRead) return; pos+=bytesRead }
      if ((await f.stat()).size!==buf.length || !buf.subarray(0,5).equals(Buffer.from('%PDF-'))) return
      return { filename, bytes:buf, digest:createHash('sha256').update(buf).digest('hex') }
    } finally {await f.close()}
  } catch (e) {
    if (['ENOENT','ELOOP','EISDIR','EACCES','EPERM','ENOTDIR','EBUSY','EIO','ENAMETOOLONG']
      .includes((e as NodeJS.ErrnoException).code || '')) return
    throw e
  }
}

export function originalResponse(file:NonNullable<Awaited<ReturnType<typeof readOriginalBytes>>>) {
  return new Response(new Uint8Array(file.bytes), { headers:{
    'Content-Type':'application/pdf', 'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(file.filename),
    'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
  } })
}
export async function serveOriginal(row:any, relation:any, media:any, siteId:string|number, dir:string) {
  const a=row?.originalApproval
  if (!hasOriginal(a) || relId(relation)!==a.mediaId || media?.id!==a.mediaId || media.category==='document' ||
      relId(media.site)!==siteId || media.visibility!=='private' || media.purpose!=='editorial' ||
      media.mimeType!=='application/pdf') return unavailable()
  const file = await readOriginalBytes(dir,media.filename)
  return file && file.digest === a.sha256.toLowerCase() ? originalResponse(file) : unavailable()
}

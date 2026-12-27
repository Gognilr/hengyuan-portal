import type { FileHandle } from 'node:fs/promises'
import { getPayload } from 'payload'
import config from '@payload-config'
import { privateHeaders } from '@/access/receipt'
import { id, language } from '@/lib/builder/command-utils'
import { clipBlock, openClip } from '@/lib/builder/footage-files'
import { publicClip } from '@/lib/builder/footage-public'
import { domainAllows } from '@/lib/site/domain-request'

export const dynamic = 'force-dynamic'
const headers = { ...privateHeaders,'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin',
  'Content-Security-Policy':"default-src 'none'; sandbox" }
const unavailable = () => new Response(null,{status:404,headers})

function range(value:string|null,size:number) {
  if (value === null) return {start:0,end:size-1}
  const match = /^bytes=(\d{0,16})-(\d{0,16})$/i.exec(value)
  if (!match || !match[1] && !match[2]) return
  const start = match[1] ? Number(match[1]) : Math.max(0,size-Number(match[2]))
  const end = match[1] && match[2] ? Math.min(size-1,Number(match[2])) : size-1
  if (start <= end && start < size) return {start,end}
}

async function handle(req:Request,{params}:{params:Promise<{segments:string[]}>}) {
  let opened:FileHandle | undefined
  try {
    const {segments} = await params
    const [site,lang,page,entry,version,kind] = segments
    if (segments.length !== 6 || kind !== 'video' && kind !== 'captions' ||
        new URL(req.url).search || req.headers.get('sec-fetch-site') === 'cross-site') return unavailable()
    const args = [+id(site),language(lang),+id(page),+id(entry),+id(version),kind] as const
    const payload = await getPayload({config})
    if (!await domainAllows(payload,req,{siteId:args[0]})) return unavailable()
    const asset = await publicClip(payload,...args)
    if (!asset) return unavailable()
    const file = opened = await openClip(asset.token,asset.data)
    if (!file) return unavailable()
    const size = asset.data.size
    const bytes = req.headers.get('range')
    const interval = range(bytes,size)
    if (!interval) return new Response(null,{status:416,headers:{...headers,'Content-Range':'bytes */'+size}})
    const {start,end} = interval
    const options = {status:bytes ? 206 : 200,headers:{
      ...headers,'Accept-Ranges':'bytes','Content-Length':String(end-start+1),
      'Content-Type':kind === 'video' ? 'video/mp4' : 'text/vtt; charset=utf-8',
      ...(bytes && {'Content-Range':'bytes '+start+'-'+end+'/'+size}),
    }}
    // Pin the first verified block before sending a success response.
    let first:Uint8Array | undefined = await clipBlock(file,asset.data,start,end)
    const current = await publicClip(payload,...args)
    if (!current || current.token !== asset.token || current.version !== asset.version) return unavailable()
    if (req.method === 'HEAD') return new Response(null,options)
    let offset = start
    const close = () => file.close().catch(() => {})
    const stream = new ReadableStream<Uint8Array>({
      async pull(out) {
        try {
          const block = first ?? await clipBlock(file,asset.data,offset,end)
          first = undefined
          offset += block.byteLength
          out.enqueue(block)
          if (offset > end) { out.close(); await close() }
        } catch {
          out.error(new Error('FOOTAGE_UNAVAILABLE'))
          await close()
        }
      },
      cancel:close,
    })
    const response = new Response(stream,options)
    opened = undefined
    return response
  } catch { return unavailable() }
  finally { await opened?.close().catch(() => {}) }
}

export {handle as GET,handle as HEAD}

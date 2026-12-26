import { constants } from 'node:fs'
import { lstat, mkdir, open, unlink, type FileHandle } from 'node:fs/promises'
import { createHash, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { sql } from '@payloadcms/db-sqlite'
import type { PayloadRequest } from 'payload'
import { privateMediaDir } from '../../access/mediaStorage'
import { hasAsciiControl } from '../ascii-controls'
import { fail, key, language } from './command-utils'
import { isoExpiry, validPhotoText } from './editorial-image'
import { footageLimits, type FootageAsset, type FootageKind, type FootageRights } from './footage-contract'
import { database, firstRow } from './store'

export type Clip = FootageRights & {
  kind:FootageKind; name:string; size:number; chunks:string[]
}
const chunkSize = 1024 * 1024
const hash = (data:Buffer) => createHash('sha256').update(data).digest('hex')
const root = () => join(privateMediaDir(),'footage')
const pending = new WeakMap<PayloadRequest,{ token:string; path:string }>()

function invalid(): never {
  fail('INVALID_PLAN','/file','请上传 128 MiB 以内的 MP4 视频或 1 MiB 以内的 UTF-8 WebVTT 字幕。')
}

// Walk container boundaries, never search the sample bytes for a magic string.
function mp4(data:Buffer) {
  let brand = false, video = false, samples = false, count = 0
  function boxes(start:number,end:number,parent:string) {
    while (start < end) {
      if (++count > 10000 || start + 8 > end) invalid()
      let length = data.readUInt32BE(start)
      const tag = data.toString('latin1',start+4,start+8)
      let body = start+8
      if (length === 1) {
        if (body + 8 > end) invalid()
        length = Number(data.readBigUInt64BE(body))
        body += 8
      } else if (!length) length = end-start
      const next = start+length
      if (next < body || next > end) invalid()
      if (!start) {
        if (tag !== 'ftyp' || next-body < 8) invalid()
        brand = /^(isom|iso[2-9]|avc1|mp4[12]|M4V |dash)$/.test(data.toString('latin1',body,body+4))
      }
      if (parent === '' && tag === 'mdat' && next > body) samples = true
      if (parent === 'mdia' && tag === 'hdlr' && next-body >= 12 &&
          data.toString('latin1',body+8,body+12) === 'vide') video = true
      if (parent === '' && tag === 'moov' || parent === 'moov' && tag === 'trak' ||
          parent === 'trak' && tag === 'mdia') boxes(body,next,tag)
      start = next
    }
  }
  boxes(0,data.length,'')
  if (!brand || !samples || !video) invalid()
}

function webvtt(data:Buffer) {
  let text:string
  try { text = new TextDecoder('utf-8',{fatal:true}).decode(data).replace(/\r\n?/g,'\n') }
  catch { invalid() }
  if (hasAsciiControl(text,'TAB+LF')) invalid()
  const [header,...cues] = text.trimEnd().split(/\n{2,}/)
  if (!/^WEBVTT(?:[ \t][^\n]*)?$/.test(header) || header.includes('-->')) invalid()
  let found = false
  for (const cue of cues) {
    if (/^NOTE(?:[ \t\n]|$)/.test(cue)) continue
    const lines = cue.split('\n')
    if (!lines[0].includes('-->')) lines.shift()
    const timing = lines.shift() ?? ''
    const match = /^((?:\d{2,}:)?[0-5]\d:[0-5]\d\.\d{3})[ \t]+-->[ \t]+((?:\d{2,}:)?[0-5]\d:[0-5]\d\.\d{3})(?:[ \t]+[^\n]*)?$/.exec(timing)
    const seconds = (time:string) => time.split(':').reduce((n,part) => n*60+Number(part),0)
    if (!match || !Number.isFinite(seconds(match[2])) || seconds(match[2]) <= seconds(match[1]) ||
        !lines.join('').trim() || lines.some(line => line.includes('-->'))) invalid()
    found = true
  }
  if (!found) invalid()
}

export async function clipUpload(input:FormData) {
  const names = ['requestId','locale','kind','file','source','license','expiresAt']
  if ([...input.keys()].length !== names.length || names.some(k => input.getAll(k).length !== 1)) fail('FORMAT')
  const requestId = key(input.get('requestId')), locale = language(input.get('locale'))
  const file = input.get('file'), kind = input.get('kind')
  const source = input.get('source'), license = input.get('license'), expiry = input.get('expiresAt')
  if (!validPhotoText(source) || !validPhotoText(license) || expiry !== '' && !isoExpiry(expiry)) fail('FORMAT')
  if (kind !== 'video' && kind !== 'captions' || !file || typeof file === 'string' || !file.size ||
      file.size > footageLimits[kind] || !validPhotoText(file.name,180) ||
      /^[.]|[/\\%?#:<>|*]/.test(file.name)) invalid()
  if (kind === 'video' ? !/\.mp4$/i.test(file.name) || file.type !== 'video/mp4'
    : !/\.vtt$/i.test(file.name) || !['','text/vtt','text/plain','application/octet-stream'].includes(file.type)) invalid()
  const bytes = Buffer.from(await file.arrayBuffer())
  if (bytes.length !== file.size) invalid()
  if (kind === 'video') mp4(bytes)
  else webvtt(bytes)
  const chunks:string[] = []
  for (let i=0; i<bytes.length; i+=chunkSize) chunks.push(hash(bytes.subarray(i,i+chunkSize)))
  const clip:Clip = { kind,name:file.name,size:file.size,chunks,source:source.trim(),license:license.trim(),
    authorized:true,expiresAt:expiry || null }
  return { requestId,locale,clip,bytes }
}

export function clipAuthorized(clip:Clip) {
  return clip.authorized === true && validPhotoText(clip.source) && validPhotoText(clip.license) &&
    (clip.expiresAt === null || isoExpiry(clip.expiresAt) && Date.parse(clip.expiresAt) > Date.now())
}

export async function saveClip(req:PayloadRequest,bytes:Buffer) {
  const token = randomUUID()
  await mkdir(root(),{recursive:true,mode:0o700})
  if (!(await lstat(root())).isDirectory()) fail('RETRY_LATER')
  const path = join(root(),token)
  const file = await open(path,'wx',0o600)
  pending.set(req,{token,path})
  try { await file.writeFile(bytes); await file.sync() } finally { await file.close() }
  return token
}

// The transaction can have committed even when its receipt could not be returned.
export async function discardUncommittedClip(req:PayloadRequest) {
  const staged = pending.get(req)
  if (!staged || req.transactionID) return
  pending.delete(req)
  try {
    const saved = await firstRow(await database(req,true),sql`SELECT id FROM site_footage WHERE footage_key=${staged.token}`)
    if (!saved) await unlink(staged.path)
  } catch { req.payload.logger.warn('BUILDER_FOOTAGE_CLEANUP_DEFERRED') }
}

async function clipPath(token:string,clip:Clip) {
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(token) ||
      !Number.isSafeInteger(clip.size) || clip.size < 1 || clip.size > footageLimits[clip.kind] ||
      !Array.isArray(clip.chunks) || clip.chunks.length !== Math.ceil(clip.size/chunkSize) ||
      !(await lstat(root())).isDirectory()) return
  const path = join(root(),token)
  const stat = await lstat(path)
  if (stat.isFile() && !stat.isSymbolicLink() && stat.size === clip.size) return path
}

export async function clipStatus(token:string,clip:Clip):Promise<FootageAsset['status']> {
  if (!clip.authorized) return 'revoked'
  if (!clipAuthorized(clip)) return 'expired'
  return await clipPath(token,clip).catch(() => null) ? 'active' : 'missing'
}

export async function openClip(token:string,clip:Clip) {
  const path = await clipPath(token,clip)
  if (!path || !clipAuthorized(clip)) return
  const file = await open(path,constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
  try {
    const stat = await file.stat()
    if (stat.isFile() && stat.size === clip.size) return file
  } catch { /* Close on metadata failure. */ }
  await file.close()
}

// Verify exactly the bytes that are served, including arbitrary seek ranges.
export async function clipBlock(file:FileHandle,clip:Clip,offset:number,end:number) {
  const index = Math.floor(offset/chunkSize)
  const start = index * chunkSize
  const data = Buffer.alloc(Math.min(clip.size-start,chunkSize))
  let filled = 0
  while (filled < data.length) {
    const { bytesRead } = await file.read(data,filled,data.length-filled,start+filled)
    if (!bytesRead) invalid()
    filled += bytesRead
  }
  if (!clipAuthorized(clip) || hash(data) !== clip.chunks[index]) invalid()
  return data.subarray(offset-start,end-start+1)
}

export async function requireClip(token:string,clip:Clip) {
  const file = await openClip(token,clip).catch(() => undefined)
  if (!file) fail('INVALID_PLAN','/file','片源或字幕不可用，请检查授权与原件。')
  try {
    for (let i=0; i<clip.size; i+=chunkSize) await clipBlock(file,clip,i,clip.size-1)
  } finally { await file.close() }
}

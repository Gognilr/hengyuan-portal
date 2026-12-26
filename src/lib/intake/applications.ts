import { createHash } from 'node:crypto'
import type { PayloadRequest } from 'payload'
import type { Supplier } from '../../payload-types'
import { hasAsciiControl } from '../ascii-controls'
import { fail, fields, positive, type Obj } from '../builder/command-utils'
import { jobWindow } from '../site/job-window'
import { completeModuleLocale } from '../site/module-locale'
import { maxApplicationBase64, maxApplicationBytes, type PublicIntake } from './contract'

const categories: readonly Supplier['supplyCategory'][] = [
  'raw_material','chemical_aux','equipment','engineering','logistics','service',
]
const base = ['siteId','siteSlug','contactName','phone','intake']

function field(value: unknown, limit: number, required = true, multiline = false) {
  if (!required && value === undefined) return ''
  if (typeof value !== 'string' || value.length > limit || (required && !value.trim()) ||
      hasAsciiControl(value,multiline ? 'TAB+LF' : undefined)) fail('FORMAT')
  return value.trim()
}

function contact(body: Obj) {
  const phone = field(body.phone,40)
  const email = field(body.email,160,false)
  if (!/^\+?[\d ().-]+$/.test(phone) || phone.replace(/\D/g,'').length < 4 ||
      (email && !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/u.test(email))) fail('FORMAT')
  return {contactName:field(body.contactName,120),phone,email}
}

// The file has no public URL, filename, media relation or user-selected owner.
// Bound the decoded size and accept a single canonical base64 representation.
export function applicationFile(raw: unknown) {
  if (raw === undefined) return
  if (typeof raw !== 'string' || raw.length > maxApplicationBase64) fail('FORMAT')
  const bytes = Buffer.from(raw,'base64')
  if (bytes.length > maxApplicationBytes || bytes.toString('base64') !== raw ||
      !bytes.subarray(0,5).equals(Buffer.from('%PDF-')) || !bytes.subarray(-1024).includes('%%EOF')) fail('FORMAT')
  return {digest:createHash('sha256').update(bytes).digest('hex'),content:raw}
}

export function registration(body: Obj, view: PublicIntake) {
  fields(body,[...base,'companyName','creditCode','supplyCategory','qualifications',...view.optional])
  const supplyCategory = categories.find(value => value === body.supplyCategory)
  if (!supplyCategory) fail('FORMAT')
  return { ...contact(body),companyName:field(body.companyName,200),creditCode:field(body.creditCode,64).toUpperCase(),
    supplyCategory,qualifications:field(body.qualifications,8000,true,true) }
}

export async function application(req: PayloadRequest, site: number, body: Obj, view: PublicIntake, source: string) {
  fields(body,[...base,'category','jobId','jobVersion','message',...view.optional])
  const id = positive(body.jobId)
  if (body.category !== 'career' || typeof body.jobVersion !== 'string') fail('FORMAT')
  const {docs} = await req.payload.find({
    collection:'jobs', req:{transactionID:req.transactionID},context:{publicSiteScope:site},
    where:{and:[{id:{equals:id}},{site:{equals:site}}]},limit:1,depth:0,
    locale:view.locale,fallbackLocale:false,overrideAccess:false,
  })
  const job = docs[0]
  if (!job || job.id !== id || job.site !== site || !completeModuleLocale('jobs',job) ||
      !jobWindow(job).canApply) fail('NOT_FOUND')
  if (job.updatedAt !== body.jobVersion) fail('STALE')
  const {title,jobCode,department,location,employmentType,deadline,updatedAt,opensAt,applyChannelId} = job
  return {
    snapshot:{id,title,jobCode,department,location,employmentType,deadline,updatedAt,opensAt,applyChannelId},
    values:{ ...contact(body),companyName:field(body.companyName,200,false),message:field(body.message,8000,true,true),
      attachmentNote:field(body.attachmentNote,200,false),
      productInterest:jobCode ? title + ' (' + jobCode + ')' : title,sourcePage:source+'#job-'+id },
  }
}

import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { createLocalReq, getPayload } from 'payload'
import config from '@payload-config'
import { currentAccount } from '@/access/current'
import { can, positiveId } from '@/access/policy'
import { moduleEnabled } from '@/access/publicSite'
import { CareersClient } from '@/components/CareersClient'
import { CarbonCareers } from '@/components/site/carbon-d/Careers'
import { PortalStyles } from '@/components/site/PortalStyles'
import { assignedDesignPack } from '@/lib/builder/brand-identity'
import '@/components/site/portal.css'
import { withPreviewRead } from '@/lib/builder/store'
import { modulePresentation } from '@/lib/design/module-presentation'
import { jobWindow } from '@/lib/site/job-window'
import { completeModuleLocale } from '@/lib/site/module-locale'

export const dynamic = 'force-dynamic'
export const metadata = { title:'岗位预览',robots:{index:false,follow:false},referrer:'no-referrer' } as const

// The URL carries no grant. Read one saved job with the current account and
// never hydrate an intake channel in this preview.
export default async function JobPreview({params,searchParams}:{
  params:Promise<{siteId:string;jobId:string}>
  searchParams:Promise<{lang?:string}>
}) {
  const {siteId,jobId} = await params
  const site = Number(siteId), id = Number(jobId)
  const {lang} = await searchParams
  if (!positiveId(site) || String(site) !== siteId || !positiveId(id) || String(id) !== jobId ||
      (lang !== 'zh' && lang !== 'en')) notFound()
  const payload = await getPayload({config})
  const {user} = await payload.auth({headers:await headers()})
  if (!user || user.collection !== 'users') notFound()
  const req = await createLocalReq({user,locale:lang,fallbackLocale:false},payload)
  const view = await withPreviewRead(req,async tx => {
    const actor = await currentAccount(tx)
    if (!actor?._sid || !can(actor,'preview',site,'jobs',id)) return
    const options = {req:tx,user:actor,locale:lang,fallbackLocale:false,overrideAccess:false,depth:0,disableErrors:true} as const
    const owner = await payload.findByID({...options,collection:'sites',id:site,draft:true})
    if (!owner || !moduleEnabled(owner,'careers') || (lang === 'en' && !moduleEnabled(owner,'bilingual'))) return
    const job = await payload.findByID({...options,collection:'jobs',id})
    if (!job || job.site !== site || !can(actor,'preview',site,'jobs',id)) return
    const carbon = owner.designVersion==='v1' && await assignedDesignPack(tx,{...owner})==='carbon'
    return {job,owner,carbon}
  })
  if (!view) notFound()
  const {owner,job,carbon} = view
  const position = {...job,...jobWindow(job)}
  return <main>
    <h1 className="px-6 py-4 text-white">岗位预览 · 仅显示已保存内容，不接收投递</h1>
    {completeModuleLocale('jobs',job)
      ? carbon ? <div className="carbon-d"><PortalStyles site={{identity:{key:'carbon'}}} surface="module"/>
          <CarbonCareers preview site={{id:site,slug:owner.slug}}
          lang={lang} jobs={[position]} selected={position} intake={null}/></div> :
        <CareersClient site={{id:site,slug:owner.slug,theme:owner.theme}} lang={lang}
          presentation={modulePresentation(owner)} jobs={[position]} splitRecruitment={false} intake={null} />
      : <p className="px-6 text-white">当前语言的岗位信息不完整，请回到原稿补齐。</p>}
  </main>
}

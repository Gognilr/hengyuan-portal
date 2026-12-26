import { createLocalReq, getPayload } from 'payload'
import config from '@payload-config'
import { currentAccount } from '@/access/current'
import { can } from '@/access/policy'
import { id } from '@/lib/builder/command-utils'
import { documentContext, documentRows } from '@/lib/builder/document-records'
import { withPreviewRead } from '@/lib/builder/store'
import { registeredPdf } from '@/lib/trust/document-read'
import { originalResponse, unavailable } from '@/lib/trust/original-response'

export const dynamic = 'force-dynamic'

// An authenticated publisher can compare just this pending edition. The
// response is an attachment. No raw Media URL or bearer token is issued.
export async function GET(req:Request, { params }:{ params:Promise<{siteId:string;id:string}> }) {
  if (process.env.PORTAL_BUILDER_V1 !== '1' || req.headers.get('sec-fetch-site') === 'cross-site') return unavailable()
  try {
    const route = await params, query = new URL(req.url).searchParams
    if ([...query].length !== 1) return unavailable()
    const site = id(route.siteId), target = +id(route.id), revision = +id(query.get('revision'))
    const payload = await getPayload({config})
    const {user} = await payload.auth({ headers:req.headers })
    if (!user || user.collection !== 'users' || !('_sid' in user) || !user._sid) return unavailable()
    const local = await createLocalReq({user,fallbackLocale:false,req:{signal:req.signal}},payload)
    const inspect = () => withPreviewRead(local,async tx => {
      const actor = await currentAccount(tx)
      if (!actor || !can(actor,'publish',site,'documents',target)) return
      tx.user = actor
      await documentContext(tx,site)
      const [item] = await documentRows(tx,site,target)
      const row = item?.row
      if (row?.publicationState !== 'pending' || row.revision !== revision || !row.fileDigest || row.withdrawnAt) return
      return {fileId:item.draft.fileId,digest:row.fileDigest}
    })
    const before = await inspect()
    if (!before?.fileId) return unavailable()
    const file = await registeredPdf(local,+site,before.fileId)
    if (!file || file.digest !== before.digest) return unavailable()
    const current = await inspect()
    if (current?.fileId !== before.fileId || current.digest !== before.digest) return unavailable()
    return originalResponse(file)
  } catch { return unavailable() }
}

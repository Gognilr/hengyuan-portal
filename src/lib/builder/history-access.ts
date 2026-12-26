import type { PayloadRequest } from 'payload'
import { can, pageHistoryAccess, siteHistoryAccess, siteIds } from '../../access/policy'
import { fail } from './command-utils'

// Only history endpoints use this decision. Writes and receipt replay still
// require a fresh restore grant for the object and its enclosing scope.
export function historyReadOnly(req:PayloadRequest,siteId:string,scope:'page'|'appearance'|'navigation'|'footer',objectId:string) {
  if (!siteIds(req.user).includes(+siteId) || scope !== 'page' && objectId !== siteId) fail('NOT_FOUND')
  if (scope === 'page') {
    const access = pageHistoryAccess(req.user,siteId,objectId)
    if (!access.history) fail('DENIED')
    return !access.restore
  }
  const access = siteHistoryAccess(req.user,siteId)
  if (scope === 'appearance' ? !access.historyAppearance : !access.historyNavigation) fail('DENIED')
  return !access.restoreAppearance || scope !== 'appearance' && !can(req.user,'configure',siteId,'sites',siteId)
}

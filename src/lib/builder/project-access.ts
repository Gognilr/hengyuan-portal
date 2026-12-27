import { can } from '../../access/policy'
import { canWriteSite } from '../site/context'

export { sitePeople as projectPeople } from './publication-access'

// Site administration permits preparing the record. Changing responsibility
// still requires a separate handover grant and acceptance by the new owner.
export function projectAccess(user:unknown,siteId:string) {
  return canWriteSite(user,siteId,'site')
}

export function mayTransfer(user:unknown,siteId:string) {
  return projectAccess(user,siteId) && can(user,'handover',siteId,'sites')
}

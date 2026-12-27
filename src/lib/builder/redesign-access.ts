import { can } from '../../access/policy'

export function redesignAccess(user:unknown,siteId:string) {
  return can(user,'publish',siteId,'pages') ||
    (can(user,'publish',siteId,'sites') && can(user,'configure',siteId,'sites'))
}

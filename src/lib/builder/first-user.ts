import { APIError, createLocalReq, type CollectionBeforeValidateHook, type Payload, type PayloadRequest } from 'payload'
import { currentAccount } from '../../access/current'
import { hasPlatform } from '../../access/policy'
import { reserveFirstUser, withBuilderTransaction } from './store'

const localSetup = new WeakSet<PayloadRequest>()
export const guardRegistration: CollectionBeforeValidateHook = async ({ req, operation, data }) => {
  if (operation !== 'create') return data
  if (req.user && hasPlatform(await currentAccount(req), 'accounts')) {
    // Invitations never carry a legacy role or a preselected site.
    return { ...data, role: 'site_editor', sites: [] }
  }
  if (req.payloadAPI === 'local' && !req.user) {
    // Synthetic fixtures are explicit non-production local calls. Never waive this
    // check for an HTTP or GraphQL request, including Payload register-first-user.
    if (localSetup.has(req) || (process.env.PORTAL_PROFILE === 'demo' && process.env.NODE_ENV !== 'production')) return data
  }
  throw new APIError('请使用本机初始化程序或由平台管理员创建账号。',403)
}

export async function initializeFirstAdmin(payload: Payload, account: {
  email: string; password: string; displayName: string
}) {
  if (!account.email?.trim() || !account.displayName?.trim() || typeof account.password !== 'string' ||
      account.password.length < 16 || account.password.length > 128) throw Error('PORTAL_INITIAL_ACCOUNT_INVALID')
  const req = await createLocalReq({},payload)
  const id = await withBuilderTransaction(req,async tx => {
    await reserveFirstUser(tx)
    localSetup.add(tx)
    try {
      const user = await payload.create({ req: tx, collection: 'users', overrideAccess: true, depth: 0,
        data: { role: 'super_admin', displayName: account.displayName.trim(), email: account.email.trim(), password: account.password } })
      if (user.role !== 'super_admin') throw Error('PORTAL_INITIAL_ACCOUNT_INVALID')
      return user.id
    } finally { localSetup.delete(tx) }
  })
  const confirmed = await payload.findByID({collection:'users', id, depth:0, overrideAccess:true,
    select:{role:true,email:true}})
  if (confirmed.role !== 'super_admin' || confirmed.email.toLowerCase() !== account.email.trim().toLowerCase()) {
    throw Error('PORTAL_INITIAL_ACCOUNT_UNCONFIRMED')
  }
  return id
}

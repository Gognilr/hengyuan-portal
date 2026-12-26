import { randomUUID } from 'node:crypto'
import { sql } from '@payloadcms/db-sqlite'
import { APIError, type Access, type CollectionConfig } from 'payload'
import { currentAccount, readPolicy } from '../access/current'
import { hasPlatform } from '../access/policy'
import { guardRegistration } from '../lib/builder/first-user'
import { appendEvent, database } from '../lib/builder/store'

const self: Access = async ({ req }) => {
  const actor = await currentAccount(req)
  return actor ? { id: { equals: actor.id } } : false
}

export const Users: CollectionConfig = {
  slug: 'users',
  auth: { useSessions: true, depth: 0 },
  hooks: {
    beforeValidate: [guardRegistration],
    beforeLogin: [async ({ user, req }) => {
      if ((await readPolicy(req, user.id))?.frozen) throw new APIError('当前账号无法登录，请联系安全管理员。', 403)
      return user
    }],
    afterChange: [async ({ req, operation, doc }) => {
      // The local first administrator and historical imports use compatibility
      // mode. A newly invited account starts with an explicit empty policy.
      if (operation !== 'create' || !req.user || req.user.id === doc.id) return doc
      const actor = await currentAccount(req)
      if (!actor || !hasPlatform(actor, 'accounts')) throw new APIError('无权创建账号。', 403)
      const db = await database(req)
      const policy = JSON.stringify({ version: 1, frozen: false, grants: [] })
      await db.run(sql`INSERT INTO account_policies (user_key,policy) VALUES (${String(doc.id)},${policy})`)
      await appendEvent(req, { actorId: actor.id, requestId: randomUUID(), action: 'invite', siteId: 'platform',
        objectKind: 'account', objectId: doc.id, fromRev: null, toRev: 1, outcome: 'success' })
      return doc
    }],
  },
  labels: { singular: '用户账号', plural: '用户账号' },
  admin: {
    group: '系统管理', useAsTitle: 'email',
    defaultColumns: ['displayName', 'email', 'department', 'updatedAt'],
    description: '新建账号默认没有站点权限。请在工作台的“账号与授权”中绑定职责、办理交接或撤销权限。',
  },
  access: {
    admin: async ({ req }) => Boolean(await currentAccount(req)),
    read: async args => hasPlatform(await currentAccount(args.req), 'accounts') || self(args),
    create: async ({ req }) => hasPlatform(await currentAccount(req), 'accounts'),
    // A platform operator cannot take over another identity by changing its
    // password or email. Freeze and session revocation use the audited service.
    update: self,
    delete: () => false,
    unlock: async ({ req }) => hasPlatform(await currentAccount(req), 'security'),
  },
  fields: [
    {
      name: 'displayName',
      type: 'text',
      label: '姓名 / 昵称',
      required: true,
    },
    {
      name: 'role',
      type: 'select',
      label: '旧角色',
      required: true,
      defaultValue: 'site_editor',
      access: {
        create: () => false, update: () => false, read: () => false,
      },
      options: [
        { label: '平台管理员', value: 'super_admin' },
        { label: '子公司管理员', value: 'site_admin' },
        { label: '商务线索专员', value: 'business' },
        { label: '招聘专员', value: 'hr' },
        { label: '合规投诉专员', value: 'compliance' },
        { label: '供方准入专员', value: 'procurement' },
        { label: '子公司内容编辑（维护绑定公司页面、产品与资讯）', value: 'site_editor' },
      ],
    },
    {
      name: 'sites',
      type: 'relationship',
      relationTo: 'sites',
      hasMany: true,
      label: '旧站点关系',
      access: {
        create: () => false, update: () => false, read: () => false,
      },
      admin: {
        description: '原站点关系仅用于尚未转换的账号。',
        condition: (data) => data?.role !== 'super_admin',
      },
    },
    {
      name: 'department',
      type: 'text',
      label: '所属部门 / 岗位',
    },
  ],
}

import { guardRegistration } from '../lib/builder/first-user'
import type { CollectionConfig } from 'payload'
import { isSuperAdmin, superAdminFieldAccess, superAdminOnly } from '../access/tenantAccess'

export const Users: CollectionConfig = {
  slug: 'users',
  auth: true,
  hooks: { beforeValidate: [guardRegistration] },
  labels: {
    singular: '用户账号',
    plural: '用户与多租户权限',
  },
  admin: {
    group: '系统管理',
    useAsTitle: 'email',
    defaultColumns: ['displayName', 'email', 'role', 'sites', 'updatedAt'],
    description: '管理平台超级管理员与各子公司运营人员，支持按公司站点隔离可见范围与维护权限。',
  },
  access: {
    read: ({ req: { user } }) => {
      if (!user) return false
      if (isSuperAdmin(user)) return true
      return { id: { equals: user.id } }
    },
    create: superAdminOnly,
    update: ({ req: { user } }) => {
      if (!user) return false
      if (isSuperAdmin(user)) return true
      return { id: { equals: user.id } }
    },
    delete: superAdminOnly,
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
      label: '平台角色',
      required: true,
      defaultValue: 'site_editor',
      access: {
        update: superAdminFieldAccess,
      },
      options: [
        { label: '平台超级管理员（全站统管）', value: 'super_admin' },
        { label: '子公司管理员（管理绑定公司站点与全部模块）', value: 'site_admin' },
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
      label: '授权管理的公司站点',
      access: {
        update: superAdminFieldAccess,
      },
      admin: {
        description: '子公司管理员和内容编辑登录后仅可见、仅可维护此处绑定的公司站点数据；平台超级管理员默认拥有全站权限。',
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

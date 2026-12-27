import { indexRedirect, removeRedirect } from '../lib/builder/hooks'
import type { CollectionConfig } from 'payload'
import {
  enforceTenantSiteHook, tenantOperation,
  tenantScopedCreate,
  tenantScopedRead,
  tenantScopedWrite,
} from '../access/tenantAccess'

const readRedirects = tenantScopedRead({ collection:'redirects', publicFilter:{active:{equals:true}} })

export const Redirects: CollectionConfig = {
  slug: 'redirects',
  labels: {
    singular: '重定向规则',
    plural: '301 重定向管理',
  },
  admin: {
    group: '系统管理',
    useAsTitle: 'from',
    defaultColumns: ['from', 'to', 'site', 'statusCode', 'active'],
    description: '保障旧版官网迁移与 SEO 权重无损继承：将旧路径自动 301/302 跳转至新版页面。',
  },
  access: {
    read: args => args.req.user || (args.req.payloadAPI === 'local' &&
      args.req.context.discoveryRedirect === true && args.req.context.publicSiteScope != null)
      ? readRedirects(args) : false,
    create: tenantScopedCreate('redirects'),
    update: tenantScopedWrite('redirects'),
    delete: tenantScopedWrite('redirects', true),
  },
  hooks: {
    beforeOperation: [tenantOperation],
    afterChange: [indexRedirect], afterDelete: [removeRedirect],
    beforeValidate: [({ data, req, originalDoc, operation }) => enforceTenantSiteHook({ data, req, originalDoc, operation })],
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'site',
          type: 'relationship',
          relationTo: 'sites',
          label: '所属公司站点',
          required: true,
          admin: { width: '35%' },
        },
        {
          name: 'from',
          type: 'text',
          label: '旧路径（相对当前站点，如 /old-products）',
          required: true,
          admin: { width: '30%' },
        },
        {
          name: 'to',
          type: 'text',
          label: '目标路径（如 /products）',
          required: true,
          admin: { width: '25%' },
        },
        {
          name: 'statusCode',
          type: 'select',
          label: '状态码',
          defaultValue: '301',
          admin: { width: '10%' },
          options: [
            { label: '301 永久', value: '301' },
            { label: '302 临时', value: '302' },
          ],
        },
      ],
    },
    {
      name: 'active',
      type: 'checkbox',
      label: '启用此规则',
      defaultValue: true,
    },
  ],
}

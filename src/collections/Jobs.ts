import type { CollectionConfig } from 'payload'
import {
  enforceTenantSiteHook, tenantOperation,
  tenantScopedCreate,
  tenantScopedRead,
  tenantScopedWrite,
} from '../access/tenantAccess'

export const Jobs: CollectionConfig = {
  slug: 'jobs',
  labels: {
    singular: '招聘岗位',
    plural: '招聘岗位管理',
  },
  admin: {
    group: '资讯与招聘',
    useAsTitle: 'title',
    defaultColumns: ['title', 'site', 'department', 'location', 'deadline', 'status'],
    description: '发布各公司社会招聘与校园招聘岗位；超过截止日期（deadline）的岗位将在前台自动锁定并禁止投递。',
  },
  access: {
    read: tenantScopedRead({ collection:'jobs' }),
    create: tenantScopedCreate('jobs'),
    update: tenantScopedWrite('jobs'),
    delete: tenantScopedWrite('jobs', true),
  },
  hooks: {
    beforeOperation: [tenantOperation],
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
          name: 'title',
          type: 'text',
          label: '岗位名称',
          required: true,
          localized: true,
          admin: { width: '40%' },
        },
        {
          name: 'jobCode',
          type: 'text',
          label: '岗位编号',
          admin: { width: '25%', placeholder: 'HY-HR-2026-01' },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'department',
          type: 'text',
          label: '所属部门',
          required: true,
          localized: true,
          admin: { width: '30%' },
        },
        {
          name: 'location',
          type: 'text',
          label: '工作地点',
          required: true,
          localized: true,
          admin: { width: '25%' },
        },
        {
          name: 'employmentType',
          type: 'select',
          label: '招聘类别',
          defaultValue: 'fulltime',
          admin: { width: '20%' },
          options: [
            { label: '社会招聘 · 全职', value: 'fulltime' },
            { label: '校园招聘 · 管培生', value: 'campus' },
            { label: '高层次研发专家', value: 'expert' },
          ],
        },
        {
          name: 'salaryRange',
          type: 'text',
          label: '参考年薪/月薪',
          localized: true,
          admin: { width: '25%', placeholder: '18–30万/年' },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'education',
          type: 'text',
          label: '学历要求',
          localized: true,
          admin: { width: '30%', placeholder: '本科及以上 / 硕士优先' },
        },
        {
          name: 'experience',
          type: 'text',
          label: '经验要求',
          localized: true,
          admin: { width: '30%', placeholder: '3年以上化工/碳材料行业经验' },
        },
        {
          name: 'deadline',
          type: 'date',
          label: '投递截止日期（过期自动禁投）',
          required: true,
          admin: { width: '25%' },
        },
        {
          name: 'status',
          type: 'select',
          label: '招聘状态',
          defaultValue: 'open',
          admin: { width: '15%' },
          options: [
            { label: '正在招聘', value: 'open' },
            { label: '已招满/关闭', value: 'closed' },
          ],
        },
      ],
    },
    {
      name: 'responsibilities',
      type: 'textarea',
      label: '岗位职责（每行一条）',
      required: true,
      localized: true,
    },
    {
      name: 'requirements',
      type: 'textarea',
      label: '任职资格（每行一条）',
      required: true,
      localized: true,
    },
  ],
}

import { randomBytes } from 'node:crypto'
import type { CollectionConfig } from 'payload'
import {
  enforceTenantSiteHook, tenantOperation,
  immutableUnlessSuper,
  tenantScopedCreate,
  tenantScopedRead,
  tenantScopedWrite,
} from '../access/tenantAccess'
import { inboxAccess, protectCase } from '../access/inbox'

export const CustomForms: CollectionConfig = {
  slug: 'custom-forms',
  labels: {
    singular: '自定义表单',
    plural: '零代码表单引擎',
  },
  admin: {
    group: '自助与扩展',
    useAsTitle: 'title',
    defaultColumns: ['title', 'slug', 'site', 'active', 'updatedAt'],
    description:
      '零代码扩展新业务收集场景：在后台自由编排字段生成表单（如展会预约、客户满意度调研、小试送样登记、培训报名），并可一键嵌入任意页面区块。',
  },
  access: {
    read: tenantScopedRead({ collection:'custom-forms', publicFilter:{active:{equals:true}} }),
    create: tenantScopedCreate('custom-forms'),
    update: tenantScopedWrite('custom-forms'),
    delete: tenantScopedWrite('custom-forms', true),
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
          label: '表单名称',
          required: true,
          localized: true,
          admin: { width: '35%' },
        },
        {
          name: 'slug',
          type: 'text',
          label: '表单标识（Slug）',
          required: true,
          admin: { width: '20%', placeholder: 'sample-request' },
        },
        {
          name: 'active',
          type: 'checkbox',
          label: '启用表单',
          defaultValue: true,
          admin: { width: '10%' },
        },
      ],
    },
    {
      name: 'description',
      type: 'textarea',
      label: '表单引导说明',
      localized: true,
    },
    {
      name: 'fields',
      type: 'array',
      label: '自定义字段定义（自由增删、拖拽排序）',
      minRows: 1,
      required: true,
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'name',
              type: 'text',
              label: '字段英文 Key',
              required: true,
              admin: { width: '25%', placeholder: 'sampleWeight' },
            },
            {
              name: 'label',
              type: 'text',
              label: '前台显示标题',
              required: true,
              localized: true,
              admin: { width: '35%' },
            },
            {
              name: 'fieldType',
              type: 'select',
              label: '控件类型',
              required: true,
              defaultValue: 'text',
              admin: { width: '25%' },
              options: [
                { label: '单行文本', value: 'text' },
                { label: '多行文本', value: 'textarea' },
                { label: '联系电话', value: 'tel' },
                { label: '电子邮箱', value: 'email' },
                { label: '下拉选择', value: 'select' },
              ],
            },
            {
              name: 'required',
              type: 'checkbox',
              label: '必填',
              defaultValue: true,
              admin: { width: '15%' },
            },
          ],
        },
        {
          type: 'row',
          fields: [
            {
              name: 'placeholder',
              type: 'text',
              label: '占位提示文案',
              localized: true,
              admin: { width: '50%' },
            },
            {
              name: 'optionsText',
              type: 'text',
              label: '下拉选项（逗号分隔，仅下拉类型填写）',
              localized: true,
              admin: { width: '50%', placeholder: '2kg 实验室样品, 20kg 中试样品, 吨袋试生产' },
            },
          ],
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'submitLabel',
          type: 'text',
          label: '提交按钮文案',
          defaultValue: '提交登记并获取回执号',
          localized: true,
          admin: { width: '40%' },
        },
        {
          name: 'successMessage',
          type: 'text',
          label: '提交成功提示文案',
          defaultValue: '您的登记信息已成功提交，我们将尽快安排专员与您联系。',
          localized: true,
          admin: { width: '60%' },
        },
      ],
    },
  ],
}

function generateFormReceipt() {
  const now = new Date()
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
  const rand = randomBytes(16).toString('hex').toUpperCase()
  return `FM-${ymd}-${rand}`
}

export const FormSubmissions: CollectionConfig = {
  slug: 'form-submissions',
  labels: {
    singular: '自定义表单提交',
    plural: '自定义表单提交记录',
  },
  admin: {
    group: '自助与扩展',
    useAsTitle: 'receiptNo',
    defaultColumns: ['receiptNo', 'form', 'site', 'status', 'createdAt'],
    description: '历史表单提交记录。请在工作台的“其他表单收件”查看和办理渠道来件。',
  },
  access: {
    read: inboxAccess('form-submissions'),
    create: () => false,
    update: inboxAccess('form-submissions', 'process'),
    delete: () => false,
  },
  hooks: {
    beforeChange: [protectCase('form')],
    beforeValidate: [
      ({ data, operation }) => {
        if (operation === 'create' && data && !data.receiptNo) {
          data.receiptNo = generateFormReceipt()
        }
        return data
      },
    ],
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'receiptNo', access:{update:immutableUnlessSuper},
          type: 'text',
          label: '回执编号',
          required: true,
          unique: true,
          admin: { width: '25%', readOnly: true },
        },
        {
          name: 'site', access:{update:immutableUnlessSuper},
          type: 'relationship',
          relationTo: 'sites',
          label: '所属公司站点',
          required: true,
          admin: { width: '25%' },
        },
        {
          name: 'form', access:{update:immutableUnlessSuper},
          type: 'relationship',
          relationTo: 'custom-forms',
          label: '来源表单',
          required: true,
          admin: { width: '25%' },
        },
        {
          name: 'status',
          type: 'select',
          label: '处理状态',
          defaultValue: 'new',
          admin: { width: '25%' },
          options: [
            { label: '待受理', value: 'new' },
            { label: '跟进处理中', value: 'processing' },
            { label: '已完成闭环', value: 'resolved' },
          ],
        },
      ],
    },
    {
      name: 'contactPhone', access:{update:immutableUnlessSuper},
      type: 'text',
      label: '核验手机号（用于前台回执进度查询）',
    },
    {
      name: 'submissionData', access: { update: immutableUnlessSuper },
      type: 'json',
      label: '结构化提交内容（JSON）',
      required: true,
    },
    {
      name: 'publicReply',
      type: 'textarea',
      label: '官方进度回复（用户凭回执号查询可见）',
    },
  ],
}

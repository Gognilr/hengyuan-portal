import { randomBytes } from 'node:crypto'
import type { CollectionConfig } from 'payload'
import { inboxAccess, protectCase } from '../access/inbox'
import { immutableUnlessSuper } from '../access/tenantAccess'

function generateSupplierReceipt() {
  const now = new Date()
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
  const rand = randomBytes(16).toString('hex').toUpperCase()
  return `SRM-${ymd}-${rand}`
}

export const Suppliers: CollectionConfig = {
  slug: 'suppliers',
  labels: {
    singular: '供应商入库申请',
    plural: '阳光供应链 · 供方入库',
  },
  admin: {
    group: '供应链与治理',
    useAsTitle: 'companyName',
    defaultColumns: ['receiptNo', 'companyName', 'site', 'supplyCategory', 'status', 'createdAt'],
    description:
      '统一受理各公司阳光供应链潜在供应商的在线注册与准入申请，支持资质审查、状态流转与回执进度自助查询。',
  },
  access: {
    read: inboxAccess('suppliers'),
    create: () => false,
    update: inboxAccess('suppliers', 'process'),
    delete: () => false,
  },
  hooks: {
    beforeChange: [protectCase('supplier')],
    beforeValidate: [
      ({ data, operation }) => {
        if (operation === 'create' && data && !data.receiptNo) {
          data.receiptNo = generateSupplierReceipt()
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
          label: '供方入库回执编号',
          required: true,
          unique: true,
          admin: { width: '30%', readOnly: true },
        },
        {
          name: 'site', access:{update:immutableUnlessSuper},
          type: 'relationship',
          relationTo: 'sites',
          label: '申请入库目标公司',
          required: true,
          admin: { width: '40%' },
        },
        {
          name: 'status',
          type: 'select',
          label: '准入审核状态',
          required: true,
          defaultValue: 'pending',
          admin: { width: '30%' },
          options: [
            { label: '待初审', value: 'pending' },
            { label: '资质核验与审厂中', value: 'reviewing' },
            { label: '已准入（合格供方）', value: 'approved' },
            { label: '未通过/退回补充', value: 'rejected' },
          ],
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'companyName', access: { update: immutableUnlessSuper },
          type: 'text',
          label: '供应商企业全称',
          required: true,
          admin: { width: '45%' },
        },
        {
          name: 'creditCode', access: { update: immutableUnlessSuper },
          type: 'text',
          label: '统一社会信用代码',
          required: true,
          admin: { width: '30%' },
        },
        {
          name: 'supplyCategory', access: { update: immutableUnlessSuper },
          type: 'select',
          label: '主营供货大类',
          required: true,
          defaultValue: 'raw_material',
          admin: { width: '25%' },
          options: [
            { label: '化工大宗原料 / 油浆 / 烃类', value: 'raw_material' },
            { label: '催化剂 / 化学助剂 / 辅料', value: 'chemical_aux' },
            { label: '静设备 / 动设备 / 仪表阀门', value: 'equipment' },
            { label: '工程 EPC / 检维修施工', value: 'engineering' },
            { label: '危化物流 / 港口仓储 / 包装', value: 'logistics' },
            { label: '分析仪器 / 数字化 IT 服务', value: 'service' },
          ],
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'contactName', access: { update: immutableUnlessSuper },
          type: 'text',
          label: '业务联系人',
          required: true,
          admin: { width: '33%' },
        },
        {
          name: 'phone', access:{update:immutableUnlessSuper},
          type: 'text',
          label: '联系电话',
          required: true,
          admin: { width: '33%' },
        },
        {
          name: 'email', access: { update: immutableUnlessSuper },
          type: 'email',
          label: '企业邮箱',
          admin: { width: '34%' },
        },
      ],
    },
    {
      name: 'qualifications', access: { update: immutableUnlessSuper },
      type: 'textarea',
      label: '核心资质与体系认证（ISO/危化经营/特种设备/业绩概述）',
      required: true,
    },
    {
      name: 'reviewNote',
      type: 'textarea',
      label: '公开审核反馈（供方通过回执号自助查询可见）',
    },
    {
      name: 'internalNotes',
      type: 'textarea',
      label: '招采中心内部评审记录（仅后台可见）',
    },
  ],
}

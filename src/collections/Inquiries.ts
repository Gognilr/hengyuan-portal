import { randomBytes } from 'node:crypto'
import { APIError, type CollectionConfig } from 'payload'
import { attachmentField, inboxAccess, protectCase } from '../access/inbox'
import { immutableUnlessSuper } from '../access/tenantAccess'

function generateReceiptNo(type: string) {
  const prefixMap: Record<string, string> = {
    inquiry: 'XJ',
    complaint: 'TS',
    career: 'ZP',
  }
  const prefix = prefixMap[type] || 'HY'
  const now = new Date()
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
  const rand = randomBytes(16).toString('hex').toUpperCase()
  return `${prefix}-${ymd}-${rand}`
}

export const Inquiries: CollectionConfig = {
  slug: 'inquiries',
  labels: {
    singular: '线索记录',
    plural: '询价 / 简历线索',
  },
  admin: {
    group: '线索中心',
    components: { edit: { beforeDocumentControls: ['./components/admin/PlatformDashboard#ClaimInquiryControl'] } },
    useAsTitle: 'receiptNo',
    defaultColumns: ['receiptNo', 'category', 'site', 'status', 'createdAt'],
    description:
      '本站历史线索。渠道来件请在工作台的“商务咨询”或“应聘收件”中办理。',
  },
  access: {
    read: inboxAccess('inquiries'),
    create: () => false,
    update: inboxAccess('inquiries', 'process'),
    delete: () => false,
  },
  hooks: {
    beforeChange: [protectCase('inquiry'),protectCase('career'),({operation,originalDoc,data})=>{
      // A status menu or normal API edit is not an assignment. Legacy in-progress rows
      // retain their historical status without inventing an employee or a first seen time.
      if(operation==='update' && data?.status && data.status!==originalDoc?.status &&
          (originalDoc?.status==='new'||data.status==='new'))throw new APIError('Use the authorized claim action for first receipt.',409)
      return data
    }],
    beforeValidate: [
      ({ data, operation }) => {
        if (operation === 'create' && data && !data.receiptNo) {
          data.receiptNo = generateReceiptNo(data.category || 'inquiry')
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
          label: '回执编号（系统自动生成）',
          required: true,
          unique: true,
          admin: {
            width: '30%',
            readOnly: true,
          },
        },
        {
          name: 'site', access:{update:immutableUnlessSuper},
          type: 'relationship',
          relationTo: 'sites',
          label: '所属公司站点',
          required: true,
          admin: { width: '35%' },
        },
        {
          name: 'category', access:{update:immutableUnlessSuper},
          type: 'select',
          label: '线索类别',
          required: true,
          defaultValue: 'inquiry',
          admin: { width: '20%' },
          options: [
            { label: '商务询价', value: 'inquiry' },
            { label: '质量与合规投诉', value: 'complaint' },
            { label: '人才招聘投递', value: 'career' },
          ],
        },
        {
          name: 'status',
          type: 'select',
          label: '处理状态',
          required: true,
          defaultValue: 'new',
          admin: { width: '15%' },
          options: [
            { label: '待受理', value: 'new' },
            { label: '跟进处理中', value: 'processing' },
            { label: '已闭环办结', value: 'resolved' },
            { label: '已归档', value: 'archived' },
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
          label: '联系人 / 投递人姓名',
          required: true,
          admin: { width: '25%' },
        },
        {
          name: 'companyName', access: { update: immutableUnlessSuper },
          type: 'text',
          label: '客户公司 / 毕业院校',
          admin: { width: '25%' },
        },
        {
          name: 'phone', access:{update:immutableUnlessSuper},
          type: 'text',
          label: '联系电话',
          required: true,
          admin: { width: '25%' },
        },
        {
          name: 'email', access: { update: immutableUnlessSuper },
          type: 'email',
          label: '电子邮箱',
          admin: { width: '25%' },
        },
      ],
    },
    { name:'companyAddress', type:'text', label:'公司地址', maxLength:240, access:{update:immutableUnlessSuper} },
    {
      type: 'row',
      fields: [
        {
          name: 'productInterest', access: { update: immutableUnlessSuper },
          type: 'text',
          label: '意向产品 / 牌号 / 应聘岗位',
          admin: { width: '50%' },
        },
        {
          name: 'quantityOrBudget', access: { update: immutableUnlessSuper },
          type: 'text',
          label: '预计采购量 / 批次信息',
          admin: { width: '25%', placeholder: '如 500 吨/月' },
        },
        {
          name: 'sourcePage', access: { update: immutableUnlessSuper },
          type: 'text',
          label: '来源页面路径',
          admin: { width: '25%' },
        },
      ],
    },
    {name:'assignedTo',type:'number',label:'当前经办人编号（0 为待重新分配）',
     admin:{readOnly:true},access:{create:()=>false,update:()=>false}},
    {name:'claimedBy',type:'number',label:'认领人编号（历史）',index:false,
     admin:{readOnly:true},access:{create:()=>false,update:()=>false}},
    {name:'claimedByName',type:'text',label:'认领时经办人',admin:{readOnly:true},access:{create:()=>false,update:()=>false}},
    {name:'claimedAt',type:'date',label:'首次认领时间',admin:{readOnly:true},access:{create:()=>false,update:()=>false}},
    {
      name: 'selection',
      type: 'json',
      label: '提交时选材快照',
      admin: { readOnly: true },
      access: { update: () => false },
    },
    {
      name: 'message', access: { update: immutableUnlessSuper },
      type: 'textarea',
      label: '需求说明 / 投诉详情 / 个人简介',
      required: true,
    },
    {
      type: 'row',
      fields: [
        {
          name: 'attachment',
          access: { read: attachmentField, update: immutableUnlessSuper },
          type: 'upload',
          relationTo: 'media',
          label: '关联附件（简历/技术规格书/凭证）',
          admin: { width: '50%' },
        },
        {
          name: 'attachmentNote',
          access: { read: attachmentField, update: immutableUnlessSuper },
          type: 'text',
          label: '附件文件名 / 备注',
          admin: { width: '50%' },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'isAnonymous', access:{update:immutableUnlessSuper},
          type: 'checkbox',
          label: '历史匿名标记',
          defaultValue: false,
          admin: { width: '40%' },
        },
        {
          name: 'publicReply',
          type: 'text',
          label: '对外进度回复（客户凭回执编号自助查询可见）',
          admin: { width: '60%' },
        },
      ],
    },
    {
      name: 'internalNotes',
      type: 'textarea',
      label: '内部跟进与处理记录（仅后台可见）',
      admin: {
        description: '供商务、品控或 HR 团队记录回访进度与闭环结果。',
      },
    },
  ],
}

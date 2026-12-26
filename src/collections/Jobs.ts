import { APIError, type CollectionConfig, type CollectionBeforeChangeHook } from 'payload'
import { currentAccount } from '../access/current'
import { can, positiveId } from '../access/policy'
import { relId } from '../lib/trust/records'
import {
  enforceTenantSiteHook, tenantOperation,
  tenantScopedCreate,
  tenantScopedRead,
  tenantScopedWrite,
} from '../access/tenantAccess'

const checkJob: CollectionBeforeChangeHook = async ({ req, data, originalDoc }) => {
  const next = { ...originalDoc, ...data }
  if (originalDoc?.publicationState === 'rehearsal' && next.publicationState !== 'rehearsal') {
    throw new APIError('演练岗位不能转为正式岗位，请另建并核准。', 409)
  }
  if (req.user && (next.publicationState === 'approved' || originalDoc?.publicationState === 'approved')) {
    const action = next.publicationState === 'approved' ? 'publish' : 'withdraw'
    if (!can(await currentAccount(req),action,relId(next.site),'jobs',originalDoc?.id)) {
      throw new APIError('请由本站岗位发布负责人核准或撤回。',403)
    }
  }
  if (next.publicationState === 'approved' && (!Number.isFinite(Date.parse(next.deadline)) ||
      (next.opensAt && !(Date.parse(next.opensAt) < Date.parse(next.deadline))) ||
      !['open','closed'].includes(next.status))) {
    throw new APIError('请核对招聘状态及起止时间。',400)
  }
  return data
}

export const Jobs: CollectionConfig = {
  slug: 'jobs',
  labels: {
    singular: '招聘岗位',
    plural: '招聘岗位管理',
  },
  admin: {
    group: '资讯与招聘',
    useAsTitle: 'title',
    defaultColumns: ['title', 'site', 'department', 'location', 'deadline', 'status', 'publicationState'],
    preview: async (doc,{req,locale}) => {
      const site = Number(relId(doc.site))
      const actor = await currentAccount(req)
      if (!positiveId(site) || !positiveId(doc.id) || !actor?._sid ||
          !can(actor,'preview',site,'jobs',doc.id)) return null
      return '/job-preview/'+site+'/'+doc.id+'?lang='+(locale === 'en' ? 'en' : 'zh')
    },
    description: '发布各公司社会招聘与校园招聘岗位；超过截止日期（deadline）的岗位将在前台自动锁定并禁止投递。',
  },
  access: {
    read: tenantScopedRead({ collection:'jobs', publicFilter:{publicationState:{equals:'approved'}} }),
    create: tenantScopedCreate('jobs'),
    update: tenantScopedWrite('jobs'),
    delete: tenantScopedWrite('jobs', true),
  },
  hooks: {
    beforeOperation: [tenantOperation],
    beforeChange: [checkJob],
    beforeValidate: [({ data, req, originalDoc, operation }) => enforceTenantSiteHook({ data, req, originalDoc, operation })],
  },
  fields: [
    {
      type: 'row', fields: [
        { name:'publicationState', type:'select', label:'公开核准', defaultValue:'pending', options:[
          {label:'待核准',value:'pending'}, {label:'演练专用',value:'rehearsal'},
          {label:'已核准公开',value:'approved'}, {label:'已撤回',value:'withdrawn'},
        ] },
        { name:'applyChannelId', type:'select', label:'投递去向', defaultValue:'none', options:[
          {label:'仅展示岗位',value:'none'}, {label:'本站应聘投递（按语言核准渠道）',value:'career'},
        ] },
        { name:'opensAt', type:'date', label:'开始投递时间（留空即随岗位开放）',
          admin:{date:{pickerAppearance:'dayAndTime'}} },
      ],
    },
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
          admin: { width: '25%', date:{pickerAppearance:'dayAndTime'} },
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

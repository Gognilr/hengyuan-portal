import type { Field } from 'payload'
import { isBuilderTransaction } from '../lib/builder/store'

// No defaults that would reinterpret legacy rows. The feature discriminator
// belongs to the existing page record and to the same Payload version.
export const industryPageFields: Field[] = [
  { name:'applicationBody', type:'textarea', localized:true, label:'应用与选型说明', maxLength:6000 },
  { name:'applicationForms', type:'json', label:'适用交付形态' },
  { name:'applicationSource', type:'text', label:'选型依据（仅工作室）', maxLength:500,
    admin:{hidden:true}, access:{read:({req}) => !!req.user && isBuilderTransaction(req)} },
  { name:'journalKey', type:'text', label:'刊物标识', maxLength:48 },
  { name:'journalName', type:'text', localized:true, label:'刊物名称', maxLength:100 },
  { name:'issueTotal', type:'number', min:1, label:'总期号' },
  { name:'issueDate', type:'text', label:'已核实出版日期', maxLength:10 },
  { name:'issueContents', type:'textarea', localized:true, label:'本期目录', maxLength:6000 },
  { name:'archivePostIds', type:'json', label:'往期报道编号' },
  { name:'coverRevision', type:'number', min:1, label:'封面版本' },
  { name:'issueYear', type:'number', min:1, label:'期刊年份' },
  { name:'issueNumber', type:'number', min:1, label:'当年期号' },
  { name:'coverMedia', type:'upload', relationTo:'media', label:'本站期刊封面' },
  { name:'tourStops', type:'array', label:'静态导览点位',
    fields:[
      {name:'key',type:'text',label:'稳定标识',required:true,maxLength:48},
      {name:'sortOrder',type:'number',label:'次序',min:0,required:true},
      {name:'title',type:'text',localized:true,label:'名称',required:true,maxLength:120},
      {name:'body',type:'textarea',localized:true,label:'说明',required:true,maxLength:5000},
      {name:'image',type:'upload',relationTo:'media',label:'本站图片'},
      {name:'imageRevision',type:'number',min:1,label:'图片版本'},
      {name:'readingPageId',type:'number',min:1,label:'延伸阅读页面'},
    ],
  },
]

// Supply evidence is separately scoped. Merely storing a public flag is not
// authorization to assert it. No new ability to certify supply is introduced.
export const supplyField: Field = {
  name:'supplyState', type:'select', label:'供应状态（无核实记录时按待核展示）',
  options:['available','research','illustrative','unverified'],
  access:{create:()=>false,update:()=>false}, admin:{readOnly:true},
}

export const gradeFields: Field[] = [
  {name:'valueMode',type:'select',label:'指标值方式',options:[
    {label:'历史顺序值（只读兼容）',value:'gradeValues'},
    {label:'按牌号编码',value:'gradeEntries'},
  ]},
  {name:'gradeEntries',type:'array',label:'按牌号登记（无值时不加行）',fields:[
    {name:'gradeCode',type:'text',label:'牌号编码',required:true},
    {name:'value',type:'text',label:'原始文本值',required:true},
  ]},
]

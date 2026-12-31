// Browser-safe vocabulary. The server validates commands against these allow-lists.
export const actionLabels = {
  domain: '绑定和核验域名', certificate: '管理 SSL 证书及续期', deploy: '部署证书', switchTraffic: '切换正式入口',
  exchange: '配置与核对本站本机数据交换', offboard: '移交、签收本站公开内容与演练退出',
  statistics: '查看获准的汇总统计',
  synthetic: '查看与登记本站本机合成观测', manualCheck: '查看与登记本站人工核对',
  runAudit: '查看本站脱敏运行与授权审计', incident: '处置本站路径与观测告警',
  notificationIncident: '处置获准统计的本站受理通知异常',
  translate: '翻译与校对新闻',
  releaseRules: '管理本站核对规则', releaseAudit: '查阅本站发布记录',
  arrange: '编排页面区段',
  read: '查看', edit: '编辑', preview: '预览', upload: '上传', publish: '发布', withdraw: '撤回',
  history: '查看版本历史', restore: '恢复为草稿', configure: '管理设置', people: '查看人员', handover: '交接',
  receive: '查看来件', process: '处理来件', claim: '领取', assign: '转派本队列来件', attachment: '查看私件',
  manageChannel: '核准本通道指引与收件设置', inspectSealed: '核阅本通道封存件',
  reviewReply: '复核投诉对外答复', exportLedger: '导出投诉脱敏台账',
  'site.create': '新建站点', 'site.lifecycle': '站点生命周期', directory: '公开目录',
  editions: '管理主题、模板、组件与模块的发行版本', fleet: '管理已授权站点的配额与批量作业',
  recovery: '核对备份、申请与审批本站隔离提取', environment: '核对环境与版本、安排停写核对',
  accounts: '管理授权', security: '账号安全', assistant: '助手配置',
}
export type Action = keyof typeof actionLabels
export const resourceLabels = {
  traffic: '公开访问统计', searchGaps: '脱敏搜索需求',
  intake: '渠道、表单与隐私', contacts: '部门联系卡',
  delivery: '物质、形态与包装', supply: '生产与供应状态',
  technical: '用途、牌号与技术指标',
  profiles: '企业资料与文化', units: '成员与业务单位', sharing: '互链与资料许可',
  links: '友情链接', accounts: '官方账号与二维码',
  sites: '站点', pages: '页面', posts: '新闻与公告', products: '产品', 'product-categories': '产品分类',
  footage: '相册与视频', documents: '文档', certificates: '证书', prices: '报价', jobs: '岗位', faqs: '常见问题',
  'ir-reports': '投资者报告', redirects: '重定向', 'custom-forms': '表单定义', media: '素材',
  inquiry: '商务询价', career: '招聘投递', complaint: '投诉', report: '举报', supplier: '供方', form: '表单来件',
}
export type Resource = keyof typeof resourceLabels
const content: Resource[] = ['pages', 'posts', 'products', 'product-categories', 'footage', 'documents', 'certificates',
  'prices', 'jobs', 'faqs', 'ir-reports', 'custom-forms', 'profiles', 'units']
const template = (actions: Action[], resources: Resource[] = []) => ({ actions, resources, platform: !resources.length })
const queue = (resource: 'complaint'|'report', extra:Action[] = []) => template([
  'receive', 'process', 'claim', 'attachment', 'assign', 'manageChannel', 'inspectSealed', ...extra,
], [resource])
export const grantTemplates = {
  site_access: template(['domain', 'certificate', 'deploy', 'switchTraffic'], ['sites']),
  integrator: template(['exchange'], ['sites']),
  custodian: template(['offboard'], ['sites']),
  quality: template(['synthetic','manualCheck'], ['sites']),
  run_auditor: template(['runAudit'], ['sites']),
  responder: template(['incident','notificationIncident'], ['sites']),
  analyst: template(['statistics'], ['traffic', 'searchGaps']),
  queue_analyst: template(['statistics'], ['inquiry', 'career', 'supplier', 'form']),
  news_translator: template(['translate'], ['posts']),
  intake_manager: template(['configure'], ['intake']),
  contact_editor: template(['edit'], ['contacts']),
  delivery_editor: template(['read', 'edit', 'restore'], ['delivery']),
  delivery_publisher: template(['read', 'publish', 'withdraw'], ['delivery']),
  technical_editor: template(['read', 'edit', 'restore'], ['technical']),
  technical_publisher: template(['read', 'publish'], ['technical']),
  supply_editor: template(['read', 'edit'], ['supply']),
  supply_reviewer: template(['read', 'publish', 'withdraw'], ['supply']),
  sharing_manager: template(['read', 'edit', 'publish', 'withdraw'], ['sharing']),
  link_editor: template(['edit'], ['links']), channel_editor: template(['edit'], ['accounts']),
  designer: template(['arrange'], ['pages']),
  history_reader: template(['history'], ['sites','pages']),
  site_admin: template(['read', 'configure', 'people', 'handover', 'releaseRules', 'releaseAudit'], ['sites', 'redirects']),
  site_editor: template(['read', 'edit', 'preview'], content),
  publisher: template(['read', 'publish', 'withdraw', 'restore'], ['sites', ...content, 'redirects']),
  uploader: template(['read', 'upload'], ['media']),
  business: template(['receive', 'process', 'claim', 'assign', 'attachment'], ['inquiry']),
  hr: template(['receive', 'process', 'claim', 'assign', 'attachment'], ['career']),
  compliance: queue('complaint',['reviewReply','exportLedger']),
  procurement: template(['receive', 'process', 'claim', 'assign', 'attachment'], ['supplier']),
  reporter: queue('report'), forms: template(['receive', 'process', 'claim'], ['form']),
  creator: template(['site.create']), lifecycle: template(['site.lifecycle']), directory: template(['directory']),
  editions: template(['editions']), fleet: template(['fleet']),
  recovery: template(['recovery']), environment: template(['environment']),
  accounts: template(['accounts']), security: template(['security']), assistant: template(['assistant']),
}
export type Duty = keyof typeof grantTemplates
export const dutyLabels: Record<Duty, string> = {
  site_access: '域名与证书管理',
  integrator: '集成负责人', custodian: '站点移交负责人',
  quality: '体验与关键路径负责人', run_auditor: '运行审计人', responder: '故障值守负责人',
  analyst: '网站运营统计', queue_analyst: '受理时效统计',
  news_translator: '新闻译校员',
  intake_manager: '渠道管理员', contact_editor: '联系资料维护人',
  delivery_editor: '形态维护人', delivery_publisher: '形态发布人',
  technical_editor: '技术维护人', technical_publisher: '技术指标发布人',
  supply_editor: '供应依据登记人', supply_reviewer: '供应核实人',
  sharing_manager: '资源负责人',
  link_editor: '链接编辑', channel_editor: '渠道编辑',
  designer: '页面设计（需同时有页面编辑权）', history_reader: '版本查阅人',
  site_admin: '网站管理员', site_editor: '内容编辑', publisher: '发布负责人', uploader: '素材管理员',
  business: '商务专员', hr: '招聘专员', compliance: '投诉专员', procurement: '供方专员',
  reporter: '举报指定人员', forms: '表单经办人', creator: '建站人', lifecycle: '站点运维',
  editions: '平台配置员', fleet: '平台运维',
  recovery: '备份运维', environment: '环境与发布运维',
  directory: '公开目录管理员', accounts: '平台授权人', security: '安全管理员', assistant: '助手配置管理员',
}
export type GrantInput = {
  duty: Duty
  actions: Action[]
  site?: number
  resource?: Resource
  objectId?: number
  locale?: 'zh' | 'en'
  expiresAt?: string
}
export type Grant = GrantInput & { id: string }
export type AccountRow = {
  id: number
  name: string
  email?: string
  version: number
  frozen: boolean
  legacyRole?: string
  creatorEligible?: boolean
  grants: Grant[]
  sessions?: number
  request?: string
}
export type AccountView = {
  actorId: number
  sessionScope: string
  manage: boolean
  security: boolean
  strong: 'unconfigured' | 'available' | 'required' | 'unavailable'
  sites: { id: number; name: string; shortName?: string; people: boolean; handover: boolean }[]
  accounts: AccountRow[]
  events: { time: string; actor: number; target: number; action: string; reason: string;
    successor?: number; site?: number; duty?: Duty }[]
}
export type AccountCommand = {
  sessionScope: string
  action: 'bind' | 'revoke' | 'handover' | 'freeze' | 'unfreeze' | 'signOut' | 'request' | 'dismiss' | 'convert' | 'requireStrong'
  requestId: string
  target: number
  version: number
  reason: string
  proof?: string
  grant?: GrantInput
  grantId?: string
  successor?: number
  successorVersion?: number
}

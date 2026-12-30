import { isDeepStrictEqual } from 'node:util'
import type { PayloadRequest } from 'payload'
import { positiveId } from '../../access/policy'
import { spaceAsciiControls } from '../ascii-controls'
import { isBrandIdentity } from '../design/brand-contract'
import { readingLines, record, records } from '../design/text'
import { canReadPage } from '../site/context'
import { displayOf, displays } from '../design/showcase'
import { catalogueKeys, catalogueLabels, catalogueView, readCatalogueTerms } from '../site/catalogue-contract'
import { readablePageSlug, validSlug } from '../site/routes'
import { scoped, type Language, type Obj } from './command-utils'
import { filingLabels, filingValue, validFiling } from './filing-contract'
import { addressKey, hasPlacement, placementsOf } from './image-slots'
import { readSiteImageMap } from './media-picker'

type Scope = 'page' | 'first' | 'appearance'
type Field = { label:string; value:unknown; text:string; locale:Language|'shared' }
export type PublicationField = { path:string; label:string; before:string; after:string; locale?:Language|'shared' }
export type HistoryReferences = { pages:Map<number,string>; images:Map<number,string> }

// Limit the projection to known editorial fields. In particular, do not walk
// arbitrary relation objects, Lexical attributes, form data or signing metadata.
export function summaryText(value: unknown) {
  if (value == null || value === '') return '未设置'
  if (typeof value === 'boolean') return value ? '是' : '否'
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  if (typeof value !== 'string') return '无法显示'
  const text = spaceAsciiControls(value)
  if (/(?:bearer\s+|(?:password|secret|session|token|cookie|authorization|api[-_]?key|密码|密钥|口令|凭据)\s*[:=：]|https?:\/\/[^\s/]+@|\/api\/|[?&][^\s=]+=)/iu.test(text)) {
    return '已隐藏敏感内容'
  }
  return text.trim() ? text : '空白'
}

// A change near the end of a long paragraph must not yield identical excerpts.
function excerpts(a:string,b:string) {
  const left = Array.from(a), right = Array.from(b)
  let i = 0
  while (i < left.length && left[i] === right[i]) i++
  function windowOf(chars:string[]) {
    const start = Math.max(0, Math.min(i - 50, chars.length - 160))
    return (start ? '…' : '') + chars.slice(start,start + 160).join('') + (start + 160 < chars.length ? '…' : '')
  }
  const before = windowOf(left), after = windowOf(right)
  return before === after ? { before:'原值 · ' + before, after:'已更改 · ' + after } : { before, after }
}

function brand(ref:string) {
  if (ref === 'text') return '本站简称'
  const parts = ref.split(':')
  return (parts[2] === 'asset' ? '定稿原标' : '授权素材 v' + parts[4]) +
    (ref.endsWith(':dark') ? ' · 深底' : ' · 白底')
}

const blocks:Record<string,string> = {
  intro:'导语', richText:'正文', mediaFigure:'图片', contactInfo:'联系方式', contentList:'列表',
}
const modules = {
  products:'产品', prices:'价格', news:'新闻', procurement:'采购', careers:'招聘', inquiries:'咨询',
  bilingual:'中英文', search:'搜索', downloads:'资料下载', certificates:'资质', footprint:'足迹',
  suppliers:'供方', selfService:'自助服务', customForms:'表单', investorRelations:'投资者关系',
}
const language = { zh:'中文', en:'英文', shared:'共用' }
const device = { common:'通用', desk:'电脑', tablet:'平板', phone:'手机' }
const imageSlot = { media:'配图', 'locations.left.media':'左侧配图', 'locations.right.media':'右侧配图' }

/** Use the current reader's access to annotate version comparisons. These
 * labels cannot be stored in a receipt or used as authority on restore. */
export async function publicationReferences(req:PayloadRequest,siteId:string,docs:Obj[],locale:Language):Promise<HistoryReferences> {
  const targets = new Set<number>(), media = new Set<number>()
  const pages = new Map<number,string>(), images = new Map<number,string>()
  function target(value:unknown) {
    if (positiveId(value) && canReadPage(req.user,siteId,value,locale)) targets.add(value)
  }
  for (const doc of docs) {
    if (String(doc.site) !== siteId) continue
    const og = record(doc.seo)?.ogImage
    if (positiveId(og)) media.add(og)
    for (const row of records(doc.layout)) {
      if (row.blockType === 'intro') {
        target(row.targetPageId)
        for (const location of records(row.locations)) target(location.targetPageId)
      }
      if (row.blockType === 'contentList') for (const item of records(row.items)) target(item.pageId)
      for (const slot of placementsOf(row)) if (slot.media && (slot.scope === 'shared' || slot.scope === locale)) {
        media.add(slot.media)
      }
    }
  }
  const ids = [...targets]
  for (let i=0; i<ids.length; i+=50) {
    const group = ids.slice(i,i+50)
    const result = await req.payload.find({ ...scoped(req,locale),collection:'pages',draft:true,limit:group.length,
      where:{and:[{site:{equals:+siteId}},{id:{in:group}}]},select:{site:true,slug:true,isHome:true} })
    for (const page of result.docs) if (String(page.site) === siteId && group.includes(page.id) &&
        readablePageSlug(page.slug,!!page.isHome)) {
      pages.set(page.id,'目标页 · 当前路径 /' + (page.isHome ? '' : summaryText(page.slug)))
    }
  }
  for (const [id,image] of await readSiteImageMap(req,siteId,locale,media)) {
    if (image.alt) images.set(id,summaryText(image.alt))
  }
  return { pages,images }
}

function project(scope:Scope, doc:Obj, locale:Language, references?:HistoryReferences) {
  const result = new Map<string,Field>()
  const local = (value:unknown) => {
    const pair = record(value)
    return pair && ('zh' in pair || 'en' in pair) ? pair[locale] : value
  }
  function add(path:string, label:string, value:unknown, lang:Language|'shared' = 'shared', text?:string) {
    if (value != null && value !== '') {
      result.set(path,{ label:language[lang] + ' · ' + label, value, text:text ?? summaryText(value),locale:lang })
    }
  }
  function group(path:string, heading:string, obj:unknown, labels:Record<string,string>, translated = false) {
    const source = record(obj)
    for (const [key,label] of Object.entries(labels)) {
      const value = source?.[key]
      add(path + '/' + key,heading + label,translated ? local(value) : value,translated ? locale : 'shared')
    }
  }
  function relation(path:string, label:string, value:unknown, description:string, names?:Map<number,string>) {
    if (Array.isArray(value) && !value.length) return
    const reference = positiveId(value) && names?.get(value)
    add(path,label,value,'shared',reference || (Array.isArray(value) ? value.length + ' 项' : description))
  }
  if (scope !== 'page') {
    group('','',doc,{ theme:'主题', themeVersion:'主题版本', colorMode:'配色方式', brandPrimary:'品牌主色', brandAccent:'强调色' })
    group('/shell','',doc.shell,{header:'页眉样式',footer:'页脚样式',density:'间距',fontPreset:'字体'})
    const identity = doc.brandIdentity
    if (isBrandIdentity(identity)) for (const key of ['header','footer'] as const) {
      add('/brandIdentity/' + key,key === 'header' ? '页眉标志' : '页脚标志',identity[key],'shared',brand(identity[key]))
    }
    if (scope === 'appearance') return result
    group('','',doc,{ name:'站点名称',shortName:'简称',industrySector:'所属行业',tagline:'宣传语',overview:'概况' },true)
    group('','',doc,{ slug:'站点路径', siteStatus:'开放状态', primaryLocale:'默认语言', catalogMode:'产品展示方式',
      logoMonogram:'文字标志' })
    group('/enabledModules','模块 · ',doc.enabledModules,modules)
    const vocabulary = readCatalogueTerms(doc.catalogTerms)?.[locale]
    for (const key of catalogueKeys) add('/catalogTerms/' + key,'目录 · ' + catalogueLabels[key],vocabulary?.[key],locale)
    group('/contact','联系信息 · ',doc.contact,{phone:'电话',email:'邮箱',stockOrCode:'代码'})
    group('/contact','联系信息 · ',doc.contact,{address:'地址',workHours:'服务时间'},true)
    relation('/logo','标志原图',doc.logo,'已选图片')
    relation('/coverImageUrl','封面',doc.coverImageUrl,'已选封面')
    const filing = doc.filing
    if (validFiling(filing)) {
      for (const key of ['icp','icpNumber','police','policeNumber','state'] as const) {
        add('/filing/' + key,filingLabels[key],filing[key],'shared',summaryText(filingValue(filing,key)))
      }
      relation('/filing/iconId','公安备案图标',filing.iconId,'已选图标')
    }
  }
  group('/seo','搜索 · ',doc.seo,{ metaTitle:'标题', metaDescription:'摘要', metaKeywords:'关键词' },true)
  relation('/seo/ogImage','分享图片',record(doc.seo)?.ogImage,'已选图片',references?.images)
  if (scope === 'first') return result
  group('','',doc,{title:'页面标题'},true)
  group('','',doc,{slug:'访问路径',pageRole:'页面角色',leadMode:'首屏布局',intakePlacement:'受理位置',featureKind:'专题类型'})
  for (const [key,label] of [['relatedProducts','关联产品'],['relatedDocuments','关联资料']] as const) {
    relation('/' + key,label,doc[key],'已关联')
  }
  group('/pageHero','',doc.pageHero,{eyebrow:'栏目眉标',summary:'子页导语'},true)
  relation('/pageHero/imageUrl','横幅图片',record(doc.pageHero)?.imageUrl,'已选图片')

  for (const [i,row] of records(doc.layout).entries()) {
    if (!validSlug(row.blockKey) || typeof row.blockType !== 'string' || !Object.hasOwn(blocks,row.blockType)) continue
    const root = '/layout/' + row.blockKey
    const heading = '第 ' + (i+1) + ' 区段 · ' + blocks[row.blockType] + ' · '
    add(root + '/order',heading + '位置',i+1)
    add(root + '/blockType',heading + '类型',row.blockType,'shared',blocks[row.blockType])
    group(root,heading,row,{title:'标题',alt:'替代文字'},true)
    const view = displayOf(local(row.showcase))
    if (view) add(root+'/showcase',heading+'展示与资料引用',view,locale,
      [displays[view.kind],view.eyebrow,view.button,view.caption,view.facts?.join('、'),view.contacts?.join('、'),
        view.sampleLimit && '精选 '+view.sampleLimit+' 条',view.splitAt && '第 '+view.splitAt+' 字后换行',view.initial && '默认第 '+view.initial+' 项',
        view.article && '关联稿件 '+view.article,view.parent].filter(Boolean).join(' · '))
    const body = local(row.body)
    add(root + '/body',heading + '正文',body,locale,summaryText(typeof body === 'string'
      ? body : readingLines(body).map(line => line.text).join('\n')))
    group(root,heading,row,{variant:'版式',hidden:'隐藏',tone:'色调',density:'间距',limit:'显示数量',source:'列表来源'})
    if (row.blockType === 'contentList') {
      const view = catalogueView(row.catalogView)
      if (view) {
        const path = root + '/catalogView/'
        const order = {name:'名称升序',nameDesc:'名称降序',newest:'最近更新',category:'分类顺序',recommended:'推荐优先'}
        add(path + 'kind',heading + '档案类型',view.kind,'shared',view.kind === 'service' ? '服务' : '产品')
        add(path + 'order',heading + '排序',view.order,'shared',view.order && order[view.order])
        add(path + 'featuredOnly',heading + '仅推荐',view.featuredOnly)
        add(path + 'categoryId',heading + '分类编号',view.categoryId)
        add(path + 'use',heading + '用途标识',view.use)
      }
    }
    group(root + '/motion',heading,row.motion,{key:'动效',version:'动效版本',mobile:'手机动效',intensity:'强度',periodMs:'周期（毫秒）'})
    relation(root + '/targetPageId',heading + '去向',row.targetPageId,'站内页面',references?.pages)
    for (const [j,item] of records(row.items).entries()) {
      const id = typeof item.id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(item.id) ? item.id : '~' + j
      const path = root + '/items/' + id
      const title = heading + '第 ' + (j+1) + ' 项 · '
      add(path + '/order',title + '位置',j+1)
      add(path + '/label',title + '链接文字',local(item.label),locale)
      relation(path + '/pageId',title + '去向',item.pageId,'站内页面',references?.pages)
    }
    for (const location of records(row.locations)) {
      if (location.key !== 'left' && location.key !== 'right') continue
      const path = root + '/locations/' + location.key
      const title = heading + (location.key === 'left' ? '左侧' : '右侧')
      add(path + '/title',title + '名称',local(location.title),locale)
      relation(path + '/targetPageId',title + '去向',location.targetPageId,'站内页面',references?.pages)
    }
    for (const image of placementsOf(row)) {
      if (!hasPlacement(image) || image.scope !== 'shared' && image.scope !== locale) continue
      const path = root + '/imageSlots/' + addressKey(image)
      const label = heading + imageSlot[image.slot] + ' · ' + device[image.device] + ' · '
      add(path + '/media',label + '图片',image.media,image.scope,
        image.media && references?.images.get(image.media) || '已选图片')
      add(path + '/none',label + '停用图片',image.none,image.scope)
      add(path + '/alt',label + '替代文字',image.alt,image.scope)
      add(path + '/x',label + '横向焦点',image.x,image.scope)
      add(path + '/y',label + '纵向焦点',image.y,image.scope)
    }
  }
  return result
}

/** Relative paths use immutable block and item identities. Internal values
 * are compared only here and never leave the server in history or receipts. */
export function publicationFields(scope:Scope, before:Obj, after:Obj, locale:Language, references?:HistoryReferences):PublicationField[] {
  const a = project(scope,before,locale,references), b = project(scope,after,locale,references)
  const fields:PublicationField[] = []
  const unset = Object.keys(before).length ? '未设置' : '尚未公开'
  for (const path of new Set([...b.keys(),...a.keys()])) {
    const from = a.get(path), to = b.get(path)
    if (isDeepStrictEqual(from?.value,to?.value)) continue
    const source = to ?? from!
    fields.push({ path,label:source.label,locale:source.locale,...excerpts(from?.text ?? unset,to?.text ?? '已移除') })
  }
  return fields
}

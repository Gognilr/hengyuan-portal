import React from 'react'
import type { ResearchFile, ResearchProduct } from '../../../lib/site/ruilai-corporate'
import { FileExpiry } from '../carbon-d/FileExpiry'
import { field } from '../operation-paths'
import { isPublicPath } from '../links'
import { Molecule, Tag } from './CatalogueParts'
import { appendParams } from './CorporateParts'
import { Action, Go } from './HomeParts'
import { Icon } from './Icon'
import { ResearchFilter } from './ResearchTools'
import { forProduct, libraryView, Notes, Rows, Search, structure, Tabs, type LibraryProps, type LibraryView } from './ResearchParts'

function normalize(text:string) {
  return text.normalize('NFKC').toLocaleLowerCase().replace(/\s+/gu,'')
}
function matching(file:ResearchFile,item:ResearchProduct) {
  return file.scope.find(target=>target.id===item.id && target.form===item.form)
}
function language(v:LibraryView,value:string) {
  return value==='zh-en'?v.t('中英共用同一原件','Chinese and English'):value==='en'?v.t('英文','English'):v.t('中文','Chinese')
}
function categories(v:LibraryView) {
  const {t} = v
  return new Map([
    ['tds',t('产品规格','Product specifications')],['msds',t('安全资料','Safety data')],['batch',t('批次报告','Batch reports')],
    ['esg',t('可持续发展报告','Sustainability report')],['brochure',t('画册与目录','Brochures and catalogues')],
    ['journal',t('期刊','Journal')],['compliance',t('合规制度','Compliance')],
  ])
}
function Filters({v}:{v:LibraryView}) {
  const {files,t,sp,base,to} = v
  const editions = Array.from(new Set(files.map(row=>row.version)))
  const languages = Array.from(new Set(files.map(row=>row.language)))
  const options:[string,string,Map<string,string>][] = [
    ['type',t('全部类型','All types'),categories(v)],
    ['language',t('全部语言','All languages'),new Map(languages.map(key=>[key,language(v,key)]))],
    ['edition',t('全部版本','All versions'),new Map(editions.map(key=>[key,key]))],
  ]
  return <div className="tx-select">
    {options.map(([key,label,values])=><ResearchFilter key={key} name={key} label={label} value={field(sp[key])}
      options={Array.from(values)} disabled={v.preview || !base}/>)}
    <b><Go link={to(t('清除筛选','Clear filters'),base)}/></b>
  </div>
}

function Book() {
  return <div className="tx-book fit" aria-hidden="true"><small>内部示例</small><b>资料核对<br/>指南</b>
    <svg viewBox="0 0 300 300" fill="none">{Array.from({length:40},(_,i)=>
      <ellipse key={i} cx={79+i*3} cy="153" rx="70" ry="111" opacity={1-i*.015}
        transform={'rotate('+(29+i)+' '+(79+i*3)+' 153)'} stroke="white" strokeWidth="1.3"/>)}</svg><span>V2</span>
  </div>
}

export function Guide({v}:{v:LibraryView}) {
  const lead = v.data?.part('rd29-lead')
  if (!v.preview || !lead || v.en) return null
  return <>
    <section className="tx-paperhead pad" {...lead.props}>
      <Tag a="资料中心" b="阅读指南"/><h1 className="hd">{lead.title}<i/></h1><p>独立演练文件　 / 　中文原件　 / 　V2</p>
    </section>
    <section className="pad section tx-paper tx-wash">
      <aside><Book/><div><h3>文件信息</h3><p>版本　 V2</p><p>语言　 中文</p><p>类型　 示例文本</p>
        <button type="button" disabled className="cta">下载示例文本<Icon name="download"/></button>
      </div></aside>
      <article><div className="tx-page"><Tag a="阅读练习" b="内部示例"/>
        <h2>收到资料，先看哪三处？</h2><p>不含企业参数，不作为技术或交易依据。</p>
        <Notes body={'文件封面|先看资料名称、适用对象与出具方。相似名称的资料容易放错文件夹，建议保留原件名。\n版本说明|把资料编号与版次一起记录。对照变更说明，确认手中的原件覆盖所需时间。\n表格脚注|记录单位和测试方法的限定条件。如果正文与脚注有出入，请向出具方核对。'}/>
        <div className="flex"><span>{lead.title}　/　V2</span><span>01　/　01</span></div></div>
        <Action link={v.to('返回资料中心',v.base)} arrow/>
      </article>
    </section>
  </>
}

function Withdrawn({v}:{v:LibraryView}) {
  const {data,t,links,to,contact,base} = v
  const lead = data?.part('rd53-lead')
  return <>
    <section className="pad tx-withdraw" {...lead?.props}>
      <figure><svg className="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round">
        <path d="M4 2h10l6 6v14H4ZM14 2v6h6M8 14h8"/>
      </svg></figure>
      <article><Tag a={t('资料中心','Document library')} b={t('原文不可用','Original unavailable')}/>
        <h1 className="hd">{lead?.title ?? t('资料已撤回','Document withdrawn')}<i/></h1>
        <p>{lead?.body ?? t('此链接已停止提供预览和下载。如已保存旧文件，请先向出具方确认是否有替代版本。',
          'This link no longer offers a preview or download. Ask the issuer whether a replacement is available before using an older copy.')}</p>
        <div className="tx-action"><Action link={to(t('返回资料中心','Back to documents'),base)} button arrow/>
          <Action link={to(t('咨询技术问题','Technical enquiry'),contact)}/></div>
      </article>
    </section>
    <Rows v={v} a={t('继续查阅','Further reading')} b={t('其他入口','Other sections')} wash items={[
      [t('产品目录','Product catalogue'),t('重新选择产品与形态','Choose another product or form'),links.products],
      [t('规格与单位','Specifications and units'),t('查看规格说明与计量基础','Review specifications and measurements'),v.specifications],
      [t('质量管理','Quality management'),t('查阅批次与版本核对方法','Check batches and revisions'),v.quality],
    ]}/>
  </>
}

function NoOriginal({v}:{v:LibraryView}) {
  const {chosen,t,contact,to,data} = v
  const lead = data?.part('rd52-lead')
  const sample = v.preview && v.data?.view==='RD52'
  const label = sample?t('异丁烷','Isobutane'):chosen?.title
  const cas = sample?'75-28-5':chosen?.substance?.cas
  const index = sample ? 1 : structure(v,chosen)
  const hasOtherFiles = chosen && v.files.some(file=>matching(file,chosen))
  return <div className="tx-item tx-wash" {...lead?.props}>
    <figure className="tx-pict">{index>=0 ? <Molecule index={index}/> : <Icon name="doc"/>}</figure>
    <article>
      {label && <Tag a={label} b={cas?'CAS '+cas:undefined}/>}
      <h2>{lead?.title ?? t('暂无公开原件','No public original available')}</h2>
      <p>{label && !hasOtherFiles && t('目前没有可公开查阅的'+label+'资料。','No public documents for '+label+' are available. ')}
        {lead?.body ?? t('可向技术人员说明所需的品级、文件类型与语言。','Tell the technical team the grade, document type and language you need.')}</p>
      <div className="tx-action"><Action link={to(t('咨询资料','Request documents'),forProduct(contact,chosen,field(v.sp.type)))} button arrow/>
        {label && <Action link={to(t('返回'+label+'档案','Back to '+label),chosen?.href)}/>}</div>
    </article>
  </div>
}

function DocumentCard({v,file}:{v:LibraryView;file:ResearchFile}) {
  const {chosen,t,base,to} = v
  const href = chosen ? matching(file,chosen)?.href : file.href
  const edition = appendParams(forProduct(base,chosen),{doc:file.id,version:file.version})
  return <FileExpiry expiresAt={file.expiresAt}>
    <div className="tx-item tx-wash">
      <figure className="tx-pict"><Icon name="doc"/></figure>
      <article>
        <Tag a={categories(v).get(file.category) ?? file.category} b={file.sourceName ?? file.targets.join(' / ')}/>
        <h2>{edition?<a href={edition}>{file.title}</a>:file.title}</h2>
        {file.summary && <p>{file.summary}</p>}
        <small>{[language(v,file.language),file.code,file.version,file.sourceName && file.targets.join(' / ')].filter(Boolean).join('　 /　 ')}</small>
        {href && isPublicPath(href) ? <Go className="cta" link={to(t('下载原件','Download original'),href)}>
          {t('下载原件','Download original')}<Icon name="download"/>
        </Go>:<div className="ui-notice">{t('暂无公开原件','No public original available')}</div>}
      </article>
    </div>
  </FileExpiry>
}

function filterFiles(v:LibraryView) {
  const {files,sp,chosen,requested} = v
  const query = normalize(field(sp.q))
  const type = field(sp.type),lang = field(sp.language),edition=field(sp.edition)
  if (requested && !chosen) return []
  return files.filter(file=>{
    if (chosen && !matching(file,chosen)) return false
    if (sp.doc!==undefined && (file.id!==sp.doc || file.version!==sp.version)) return false
    if (type && file.category!==type || lang && file.language!==lang || edition && file.version!==edition) return false
    if (!query) return true
    const contains = (value?:string|null)=>!!value && normalize(value).includes(query)
    if ([file.title,file.summary,file.code,...file.targets].some(contains)) return true
    return (chosen?[chosen]:v.products).some(p=>matching(file,p) &&
      [p.title,p.parent,p.substance?.name,p.substance?.cas,p.substance?.formula,
        p.href===v.links.solid?v.t('固酐 固态顺酐','Solid maleic anhydride'):undefined].some(contains))
  })
}

export function DocumentLibrary({v}:{v:LibraryView}) {
  const {data,t,chosen,to,preview} = v
  if (v.withdrawn || preview && data?.view==='RD53') return <Withdrawn v={v}/>
  const lead = data?.part('rd28-lead')
  const sample = preview && !v.en && data?.view!=='RD52' && data?.part('rd29-lead')
  const results = filterFiles(v)
  const count = results.length+(sample?1:0)
  return <>
    <section className="tx-library pad tx-wash" {...lead?.props}>
      <Tag a={t('技术与质量','Technology and quality')} b={t('资料检索','Find documents')}/>
      <div className="flex"><h1 className="hd">{lead?.title ?? t('资料中心','Document library')}<i/></h1><Search v={v}/></div>
    </section>
    <Tabs v={v}/>
    <section className="pad tx-search">
      <Filters v={v}/>
      <div className="tx-count flex">
        <span>{t('共 '+count+' 份资料',count+' document'+(count===1?'':'s'))}</span>
        <span>{chosen?t('已选　','Selected: ')+chosen.title:preview && data?.view==='RD52'?t('已选　异丁烷','Selected: Isobutane'):
          t('按资料名称排序','Sorted by document name')}</span>
      </div>
      {sample && <div className="tx-item tx-wash" {...sample.props}>
        <figure><Book/></figure><article><Tag a="阅读指南" b="内部示例"/>
          <h2>{sample.title}</h2><p>收到资料，先看哪三处？从封面、版本说明到表格脚注，练习核对原文。示例文件不含企业产品参数。</p>
          <small>中文　　/　　V2　　/　　文本</small>
          <Go className="cta" link={to('预览示例')}>预览示例<Icon name="ar"/></Go></article>
      </div>}
      {results.map(file=><DocumentCard key={file.id+'-'+file.version} file={file} v={v}/>)}
      {!count && <NoOriginal v={v}/>}
      <p className="tx-tip">{lead?.body ?? t('顺酐与固酐可分别查询。查找固酐资料时，请确认文件注明适用于固态顺酐。',
        'Search for maleic anhydride and its solid form separately. Confirm that the document applies to solid maleic anhydride.')}</p>
    </section>
    <Rows v={v} a={t('资料说明','Document types')} b={t('需要哪种文件？','Which file do you need?')} wash
      items={v.types.map(item=>[item.title,item.body,forProduct(v.base,chosen,item.key)])}/>
  </>
}

export function RuilaiDownloads(props:LibraryProps) {
  return <div className="rd-tech tech" lang={props.lang==='zh'?'zh-CN':'en'}>
    <DocumentLibrary v={libraryView(props)}/>
  </div>
}

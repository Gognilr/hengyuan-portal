import React from 'react'
import type { Locale } from '../../../lib/design/public-model'
import { carbonFeature, carbonSheetHref } from '../../../lib/site/carbon-read'
import { carbonMethods } from '../../../lib/site/carbon-methods'
import { validSlug } from '../../../lib/site/routes'
import { field, listingHref, type SearchParams } from '../operation-paths'
import { technicalRows } from '../Comparison'
import { selectTechnical } from '../technical-selection'
import { carbonAsset } from './assets'
import { applicationPair, detailLink, sheetLink, columnLabel, columnUse, sourceFilters } from './detail-model'
import { Icon } from './Icon'
import type { CarbonLinks, CarbonRecord } from './model'
import { FileExpiry } from './FileExpiry'
import { recognitionNews } from './Credentials'

export type CarbonFile = {
  id:number|string;title:string;summary?:string|null;category:string;docCode?:string|null;version?:string|null
  languageTag?:string|null;targets:string[];expiresAt?:string|null;sourceName?:string;href?:string
}
type Props = {
  lang:Locale;links:CarbonLinks;records:readonly CarbonRecord[];files:CarbonFile[];sp:SearchParams
}

function lookup(text:string) {
  return text.trim().normalize('NFKC').toLowerCase().replace(/\s+/gu,'')
}

function target(href:string,sp:SearchParams,tab:string,clear=false) {
  const [path,query] = href.split('?')
  const p = new URLSearchParams(query)
  if (tab) p.set('tab',tab)
  for (const key of ['product','sheet','version','diff','method','edition','q','language',...sourceFilters.map(k=>'from-'+k)]) {
    if (clear && ['q','language','method','edition'].includes(key)) continue
    const value = field(sp[key])
    if (value) p.set(key,value)
  }
  for (const value of (Array.isArray(sp.column)?sp.column:[sp.column]).slice(0,2)) {
    if (field(value)) p.append('column',field(value))
  }
  return path+(p.size?'?'+p:'')
}
export function carbonDownloadAlternate(href:string,sp:SearchParams) {
  const tab = field(sp.tab)
  return target(href,sp,['methods','quality','sheets','batch'].includes(tab)?tab:'',false)
}

function productSource(record:CarbonRecord,sp:SearchParams) {
  if (record.slug!==sp.product) return record.href
  const context:Record<string,string> = {}
  for (const key of sourceFilters) {
    const value = field(sp['from-'+key])
    if (value) context[key] = value
  }
  return detailLink(record.href,context)
}

function filterScope({records,sp}:Props) {
  const product = records.find(record=>record.slug===sp.product)
  const selected = product && selectTechnical(product.technical,sp)
  const sheet = selected?.sheet
  const scoped = sp.product!==undefined || sp.sheet!==undefined || sp.column!==undefined || sp.version!==undefined
  const unavailable = scoped && (!product || !!selected?.issue || !sheet || (sp.version!==undefined && sp.version!==sheet.version))
  const pair = product && sheet && selected && !unavailable
    ? sheetLink(productSource(product,sp),sheet,selected.columns,selected.diff==='1') : undefined
  return {product,sheet,selected,unavailable,pair,scoped}
}

function Search({props,methods=false}:{props:Props;methods?:boolean}) {
  const {lang,links,sp} = props
  const en = lang==='en'
  const tab = methods?'methods':field(sp.tab)
  const path = links.downloads
  if (!path) return null
  const [action,query] = target(path,sp,tab,true).split('?')
  const label = methods ? en?'Search by test or method code':'搜索项目名称或方法编号'
    : en?'Search by document or use':'搜索资料名称或用途'
  return <form role="search" method="get" action={action} className={methods?'':'xt-filters flex'}>
    {Array.from(new URLSearchParams(query)).map(([key,value],i)=>
      <input key={i} type="hidden" name={key} value={value}/>)}
    <div className="xt-search flex"><Icon name="search"/>
      <input type="search" name="q" defaultValue={field(sp.q)} aria-label={label} placeholder={label} maxLength={128}/>
      <button className="circle" aria-label={en?'Search':'搜索'}><Icon name="next"/></button></div>
    {!methods && <select name="language" defaultValue={field(sp.language)} className="xt-language row"
      aria-label={en?'Document language':'资料语言'}>
      <option value="">{en?'All languages':'全部语言'}</option>
      <option value={lang}>{en?'English':'中文'}</option><option value="zh-en">中文 / English</option>
    </select>}
  </form>
}

function Empty({props,methods=false,stale=false}:{props:Props;methods?:boolean;stale?:boolean}) {
  const {lang,links,sp} = props
  const en = lang==='en'
  const path = links.downloads
  return <div className="xt-note" role="status">
    <p>{stale ? en?'The selected table or version is unavailable.':'所选指标表或版本已不可用。'
      : en?'No matching results.':'未找到匹配内容'}</p>
    {path && <a className="link" href={target(path,stale?{}:sp,methods?'methods':'',true)}>
      {en?'Clear search':'清除搜索'}</a>
    }
  </div>
}

function Methods(props:Props) {
  const {lang,records,links,sp} = props
  const en = lang==='en'
  const {product,sheet,selected,unavailable,pair} = filterScope(props)
  const q = lookup(field(sp.q))
  const rows = unavailable ? [] : (product?[product]:records).flatMap(record=>
    carbonMethods(record,sheet).filter(m=>(sp.method===undefined || m.id===sp.method) &&
      (sp.edition===undefined || m.version===sp.edition) &&
      [m.name,m.code,m.version,m.condition,m.scope,m.specimen].some(s=>lookup(s).includes(q)))
      .map(method=>({method,record})))
  const anchored = new Set<string>()
  const conditions = rows.filter(r=>r.method.condition)
  return <>
    <section className="pad xt-sec xt-reveal xt-method xt-tint">
      <figure><img className="shot" src={carbonAsset('C-M09')} alt={en?'Sample inspection':'研究人员观察样品'}/></figure>
      <article><article className="xt-title"><div className="route">Test Methods</div>
        <h1>{en?'Test methods':'检验方法'}</h1>
        <p>{en?'Look up a test method by property or check its test conditions by standard number.':
          '从检验项目查方法编号，也可以按标准编号核对公开表中的试验条件。'}</p></article>
        <Search props={props} methods/></article>
    </section>
    <section className="pad xt-sec xt-methods">
      <div className="xt-shcap flex"><h2>{en?'Method index':'方法索引'}</h2>
        {(pair || (!unavailable && links.compare)) && <a className="link" href={pair ?? links.compare}>
          {en?'Compare uses':'对照用途指标'}<Icon name="compare"/></a>}</div>
      {!!rows.length && <div className="xt-methodlist">
        <div><span>{en?'Property':'检验项目'}</span><span>{en?'Method':'方法编号'}</span><span>{en?'Notes':'原表附注'}</span></div>
        {rows.map(({record,method:m},i)=>{
          const id = anchored.has(m.id) ? undefined : 'method-'+m.id
          anchored.add(m.id)
          const inSelection = selected?.columns.some(column=>m.values.some(value=>value.id===column.id))
          const href = pair && inSelection ? pair :
            carbonSheetHref(productSource(record,sp),m.sheet,m.values.slice(0,2).map(v=>v.id))
          return <article key={i} id={id} tabIndex={-1}>
            <b><a href={href}>{m.name}</a>{(!product && records.length>1 || !sheet && (record.technical?.sheets.length ?? 0)>1)
              && <small>{record.name} · {m.title} · {m.revision}</small>}</b>
            <span><bdi>{m.code}</bdi><small>{m.version || (en?'Edition to be confirmed':'版次待核')}</small></span>
            <span>{[m.scope,m.specimen,m.condition].filter(Boolean).join(' · ') || (en?'No additional conditions listed':'未列附加条件')}</span>
            <Icon name="go"/>
          </article>
        })}
      </div>}
      {!rows.length ? <Empty props={props} stale={!!unavailable || sp.method!==undefined} methods/> :
        <div className="xt-note">{en?'Confirm the cited edition and current status with the quality team.':
          '引用标准的版本与现行状态请向质量部门核实。'}</div>}
      {(sp.method!==undefined || q) && links.methods && <a className="link" href={target(links.methods,sp,'methods',true)}>{en?'Method index':'方法索引'}</a>}
    </section>
    {!!conditions.length && <section className="pad xt-sec xt-split xt-tint">
      <article className="xt-title"><div className="route">Test Conditions</div><h2>{en?'Test conditions':'如何看附注'}</h2></article>
      <div className="xt-rows">{conditions.map(({method:m},i)=><article key={i}>
        <em>{String(i+1).padStart(2,'0')}</em><div><h3>{m.name}</h3><p>{m.condition}　/　{m.code} {m.version}</p></div>
      </article>)}</div>
    </section>}
  </>
}

function Quality(props:Props) {
  const {lang,links,records} = props
  const en = lang==='en'
  const feature = carbonFeature(records)
  const sheet = feature?.sheet
  const columns = sheet ? applicationPair(sheet) : []
  const rows = sheet ? technicalRows(sheet,columns) : []
  const summary = rows.filter(row=>row.summary)
  return <>
    <section className="c-qtop pad">
      <article><div className="route">Quality &amp; Testing</div><h1>{en?'Quality and testing':'质量与检测'}</h1>
        <p>{en?'How do requirements for electrode bodies and nipples differ?':'同一种油系针状焦，用在电极本体与接头，检验要求有什么差别？'}</p>
        {sheet && <a className="btn" href="#limits">{en?'Compare uses':'核对用途指标'}<Icon name="down"/></a>}</article>
      <figure className="c-image"><img className="shot" src={carbonAsset('C-M17')} alt={en?'Laboratory':'实验室'}/>
        <figcaption>{en?'Carbon Materials Research Institute　/　Laboratory':'高端碳材料研究院　/　实验室'}</figcaption></figure>
    </section>
    {!sheet && <p className="pad" role="status">{en?'No directly comparable specifications.':'暂无可直接比较的指标。'}</p>}
    {sheet && <section className="c-sec pad c-metric" id="limits" tabIndex={-1}>
      <div><div className="route">By Application</div>
        <h2>{en?'Requirements by application':<>用途不同，<br/>指标各有侧重</>}</h2>
        <p>{en?'Check the test method and batch report before assessing a batch.':'判断一批材料是否符合要求，还需核对试验方法和批次报告。'}</p></div>
      <article><div className="c-table">
        <div><b>{en?'Property':'检验项目'}</b>{columns.map(c=>{
          const sample = feature?.samples.find(s=>s.sheetId===sheet.id && s.columnId===c.id && s.image)
          return <b key={c.id}>{sample?.image && <span className="plate"><img src={sample.image.src} alt={sample.image.alt}/></span>}
            {columnLabel(sheet,c,lang)}</b>
        })}</div>
        {(summary.length ? summary : rows).map(row=><div key={row.id}><span>{row.name}
          {row.state==='incomparable' && <small>{en?'Not directly comparable':'不可直接比较'}</small>}</span>
          {row.cells.map((cell,i)=><strong key={columns[i].id}>
            {cell && cell.operator!=='missing' ? <bdi>{cell.raw}{cell.unit && !cell.raw.trimEnd().endsWith(cell.unit) && ' '+cell.unit}</bdi>
              : <small>{en?'Not provided':'未提供'}</small>}
            {cell?.pending && <small>{en?'Pending review':'限值待核'}</small>}
            {cell && <small>{[cell.method,cell.version,cell.condition,cell.specimen,cell.scope].filter(Boolean).join(' · ')}</small>}
          </strong>)}</div>)}
      </div>
      <small>{sheet.title} · {sheet.version} · {en?'Selection limits, not batch results.':'用途指标摘自公开检验表，非批次实测值。'}</small>
      {links.compare && <a className="link" href={links.compare}>{en?'All properties':'查看全部指标'} <Icon name="go"/></a>}
      </article>
    </section>}
    <section className="c-col c-sec pad c-method"><div><div className="route">Method &amp; Conditions</div>
      <h2>{en?'Test conditions':'读懂检测条件'}</h2></div>
      <div><div className="c-list">{rows.flatMap(row=>{
        const notes = [...new Set(row.cells.flatMap(cell=>cell?.condition ?
          [[cell.condition,cell.method,cell.version].filter(Boolean).join(' / ')] : []))]
        return notes.length ? [<article key={row.id}><div><h3>{row.name}</h3><p>{notes.join(' · ')}</p></div></article>] : []
      })}</div><div className="buttons">
        {links.methods && <a className="link" href={links.methods}>{en?'Test methods':'检验方法'}</a>}
        {links.certificates && <a className="link" href={links.certificates}>{en?'Credentials':'资质与荣誉'}</a>}
      </div></div></section>
  </>
}

function Library(props:Props) {
  const {lang,records,links,sp,files} = props
  const en = lang==='en'
  const {product,sheet,selected,unavailable,pair} = filterScope(props)
  const query = lookup(field(sp.q))
  const language = field(sp.language)
  const tab = field(sp.tab)
  const search = (...values:(string|null|undefined)[])=>!query || values.some(value=>value && lookup(value).includes(query))
  const choices = (product?[product]:records).flatMap(record=>(record.technical?.sheets ?? []).flatMap(item=>
    (sheet && sheet.id!==item.id || unavailable || tab==='batch' || language==='zh-en') ? [] :
    item.columns.flatMap(column=>{
      if (!search(record.name,column.label,item.title,item.version)) return []
      const sample = record.technical?.samples.find(s=>s.sheetId===item.id && s.columnId===column.id && s.image)
      const use = columnUse(column)
      const caption = item.id==='r14-needle-coke' && use && use!=='anode' && !en ?
        use==='electrode'?'石墨电极用油系针状焦':'石墨电极接头用油系针状焦' : item.title
      return [<article key={JSON.stringify([record.id,item.id,column.id])}>
        {sample?.image && <figure><div className="plate"><img src={sample.image.src} alt={sample.image.alt}/></div></figure>}
        <div><small>{column.kind==='grade' ? en?'Grade':'牌号' : en?'By application':'用途指标表'}　/　{columnLabel(item,column,lang)}</small>
          <h3>{caption}</h3><p>{record.name}　·　{item.version}</p></div>
        <a className="link" href={sheetLink(productSource(record,sp),item,[column])}>{en?'Read and print':'阅读与打印'}<Icon name="file"/></a>
      </article>]
    })))
  const visible = files.filter(f=>!unavailable && tab!=='sheets' && (tab!=='batch' || f.category==='batch') &&
    (!language || language===f.languageTag || language===lang && f.languageTag==='zh-en') &&
    search(f.title,f.docCode,f.version,f.sourceName,f.summary,...f.targets))
  const rows = visible.flatMap(file=>{
    const references = (product?[product]:records).flatMap(r=>(r.documents ?? []).flatMap(ref=>{
      const current = r.technical?.sheets.find(t=>t.id===ref.sheet && (!sheet || t.id===sheet.id))
      if (!current || ref.id!==file.id) return []
      const version = ref.fixed ? ref.version : current.version
      const label = [r.name,current.title,version].join(' · ')
      const key = r.id+'-'+ref.sheet
      return [version===current.version ? <a key={key} href={pair ?? carbonSheetHref(productSource(r,sp),current.id,[])}>{label}</a> :
        <span key={key}>{label} · {en?'Earlier edition':'原引用版次'}</span>]
    }))
    if (product && !references.length) return []
    return [<FileExpiry key={file.id} expiresAt={file.expiresAt}>
      <div><small>{[file.docCode,file.version,file.languageTag,file.sourceName].filter(Boolean).join(' · ')}</small>
        <h3>{file.title}</h3>{file.summary && <p>{file.summary}</p>}{!!file.targets.length && <p>{file.targets.join(' · ')}</p>}
        {references.map((item,i)=><p key={i}>{item}</p>)}</div>
      {file.href ? <a href={file.href} className="link">{en?'Download original PDF':'下载核准 PDF 原件'}<Icon name="file"/></a>
        : <span>{en?'Description only':'仅提供说明'}</span>}
    </FileExpiry>]
  })
  const path = links.downloads
  const tabs = [['',en?'All resources':'全部资料'],['sheets',en?'Specifications':'用途指标表'],
    ['certificates',en?'Credentials':'资质荣誉'],['batch',en?'Batch reports':'批次报告']]
  return <>
    <section className="xt-hero white pad fit xt-lab">
      <img className="shot bleed" src={carbonAsset('C-M17')} alt=""/>
      <article><div className="route">Resource Library</div><h1>{en?'Resources and credentials':'资料与资质'}</h1>
        <p>{en?'Find specifications, test methods and credentials by application.':'按用途查找针状焦指标，查阅检验依据与企业资质。'}</p></article>
    </section>
    <div className="xt-tabs pad">{tabs.map(([key,label])=>{
      const href = key==='certificates'?links.certificates:path && target(path,sp,key)
      return href && (key!=='sheets' || links.products) ? <a key={key} href={href}>
        <span className={tab===key?'xt-on':''}>{label}</span></a> : null
    })}</div>
    <section className="pad xt-sec xt-archive">
      <Search props={props}/>
      <div className="xt-files">{choices}{rows}</div>
      {!choices.length && !rows.length && <Empty props={props} stale={!!unavailable}/>}
      {pair && <a className="link" href={pair}>{en?'Return to table':'返回指标表'}</a>}
      {selected && path && <a className="link" href={path}>{en?'All resources':'全部资料'}</a>}
      <div className="buttons">
        {links.methods && <a className="link" href={target(links.methods,sp,'methods',true)}>{en?'Test methods':'检验方法'}</a>}
        {links.quality && <a className="link" href={links.quality}>{en?'Quality and testing':'质量与检测'}</a>}
      </div>
    </section>
    {!tab && !query && !language && !unavailable && !selected && links.certificates &&
      <ResourceCredentials lang={lang} links={links}/>}
  </>
}

async function ResourceCredentials({links,lang}:Pick<Props,'lang'|'links'>) {
  const siteSlug = links.downloads?.split('/')[2]
  if (!validSlug(siteSlug)) return null
  const root = '/sites/'+siteSlug
  if (links.downloads!==listingHref(root+'/downloads',lang) ||
      links.certificates!==listingHref(root+'/certificates',lang)) return null
  const articles = await recognitionNews({siteSlug,lang,links,newsEnabled:links.news===listingHref(root+'/news',lang)})
  const en = lang==='en'
  return <section className="pad xt-sec xt-split xt-tint">
    <article className="xt-title"><div className="route">Credentials</div><h2>{en?'Systems and recognition':'体系与荣誉'}</h2>
      <p>{en?'Check original certificates for scope and validity.':'证书原件、范围与有效期请另行核实。'}</p>
    </article>
    <article>
      {!!articles.length && <div className="xt-rows">{articles.slice(0,3).map((item,i)=><article key={item.id}>
        <em>{String(i+1).padStart(2,'0')}</em><div><h3><a href={item.href}>{item.resourceTitle}</a></h3>
          <p><time dateTime={item.date.replaceAll('.','-')}>{item.date}</time>　{en?'Company news':'企业新闻'}</p></div>
        <Icon name="go"/>
      </article>)}</div>}
      <div className="xt-act"><a className="link" href={links.certificates}>
        {en?'Recognition and certification':'查阅资质与荣誉'}<Icon name="go"/></a></div>
    </article>
  </section>
}

export function Resources(props:Props) {
  const tab = field(props.sp.tab)
  return <div className="cd-resources"><div className="tech corp">
    {tab==='methods' && props.links.methods ? <Methods {...props}/> :
      tab==='quality' ? <Quality {...props}/> : <Library {...props}/>}
  </div></div>
}

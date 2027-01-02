'use client'

import React, { useState, useSyncExternalStore } from 'react'
import { SymbolIcon } from '../AdminBrand'
import { isProductGrid } from '../../../lib/design/registry'
import { catalogueFacets, catalogueKind, catalogueOrder, catalogueTree, catalogueView,
  type CatalogueView } from '../../../lib/site/catalogue-contract'
import { projectApplicationSelection } from '../../../lib/site/materials/application-selection'
import { catalogueRows, type CatalogueDisplay, type CatalogueRule, type useCatalogueSource } from './catalogue-source'
import type { EditableBlock, PageSummary } from './contracts'
import { StudioHeader } from './StudioHeader'
import { productWorkspaceHref } from './content-modules'
import { Dialog, Notice } from './ui'
import s from './studio.module.css'
import d from './catalogue-display.module.css'

type Props = {
  block:EditableBlock
  data:CatalogueDisplay
  patch:(value:Partial<CatalogueRule>) => void
  leadGallery:boolean
}
const layouts = {rows:'清单',gallery:'图廊',precisionTwoCol:'精密双列卡',categoryFourCol:'四列分类索引'}
const modes = {normal:'常规',missing:'缺图',single:'单牌号',withdrawn:'资料撤回'}
const devices = {desktop:'desktop_windows',tablet:'tablet_mac',phone:'smartphone'}

function viewportDevice() {
  if (window.matchMedia('(max-width: 680px)').matches) return 'phone'
  return window.matchMedia('(max-width: 1100px)').matches ? 'tablet' : 'desktop'
}

function watchViewport(change:()=>void) {
  window.addEventListener('resize',change)
  return () => window.removeEventListener('resize',change)
}

function Rules({block,data,patch,leadGallery,preview=false}:Props & {preview?:boolean}) {
  const view = block.catalogView ?? {}
  const tree = catalogueTree(data.categories)
  const selected = projectApplicationSelection(data.rows,view.use)
  const choices = catalogueFacets(data.rows)
  function change(values:CatalogueView) {
    const next = catalogueView({...view,...values})
    if (next) patch({catalogView:Object.keys(next).length ? next : null})
  }
  return <div className={d.rules}>
    <label>档案类型<select data-field="catalogView/kind" value={view.kind ?? ''} onChange={event => {
      const value = event.target.value
      change({kind:catalogueKind(value) ? value : undefined})
    }}>
      <option value="">产品与服务</option><option value="product">仅产品</option><option value="service">仅服务</option>
    </select></label>
    {data.categoryAccess && <label>目录分类<select data-field="catalogView/categoryId" value={view.categoryId ?? ''}
      onChange={event => change({categoryId:Number(event.target.value) || undefined})}>
      <option value="">全部分类</option>
      {view.categoryId && !tree.has(view.categoryId) && <option value={view.categoryId} disabled>原分类不可用</option>}
      {Array.from(tree,([id,{path}]) => <option key={id} value={id}>{path.map(row => row.name).join(' / ')}</option>)}
    </select></label>}
    {(choices.length > 0 || view.use) && <label>用途筛选<select data-field="catalogView/use" value={view.use ?? ''}
      onChange={event => change({use:event.target.value || undefined})}>
      <option value="">全部用途</option>
      {view.use && !choices.some(item => item.key === view.use) && <option value={view.use}
        disabled={selected.state !== 'selected'}>{selected.state === 'selected' ? selected.label : '原用途不可用'}</option>}
      {choices.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
    </select></label>}
    <div className={d.half}>
      <label>排序<select data-field="catalogView/order" value={view.order ?? ''} onChange={event => {
        const value = event.target.value
        change({order:catalogueOrder(value) ? value : undefined})
      }}>
        <option value="">沿用目录</option><option value="recommended">推荐优先</option>
        <option value="name">名称升序</option><option value="nameDesc">名称降序</option>
        <option value="newest">最近更新</option>{data.categoryAccess && <option value="category">分类顺序</option>}
      </select></label>
      <label>展示数量<select data-field="limit" value={block.limit ?? 3}
        onChange={event => patch({limit:Number(event.target.value)})}>
        {Array.from({length:12},(_,i) => <option key={i} value={i + 1}>{i + 1} 项</option>)}
      </select></label>
    </div>
    <label className={d.toggle}>仅展示精选档案<input data-field="catalogView/featuredOnly" type="checkbox" role="switch"
      checked={!!view.featuredOnly} onChange={event => change({featuredOnly:event.target.checked || undefined})}/></label>
    {preview && <div className={d.layout}>展示方式
      <div className={d.half} role="group" aria-label="展示方式">
        {(Object.keys(layouts) as (keyof typeof layouts)[]).map(key => {
          return <button type="button" key={key} data-field={key === block.variant ? 'variant' : undefined}
            aria-pressed={block.variant === key} onClick={() => patch({variant:key})}>
            <SymbolIcon name={key === 'rows' ? 'format_list_bulleted' : 'grid_view'}/>{layouts[key]}
          </button>
        })}
      </div>
      {leadGallery && block.variant === 'rows' && <small>当前首屏指定为图廊。要显示清单，请先在页面属性中调整首屏布局。</small>}
    </div>}
    {(view.kind || view.categoryId || view.use || view.featuredOnly) && <button type="button" className={s.action}
      onClick={() => change({kind:undefined,categoryId:undefined,use:undefined,featuredOnly:undefined})}>清除筛选</button>}
  </div>
}

function DisplayDialog({block,data,patch,page,siteName,leadGallery,draft,edit,close}:Props & {
  page:PageSummary; siteName:string; draft:CatalogueRule; edit:(next:CatalogueRule)=>void; close:()=>void
}) {
  const [mode,setMode] = useState<keyof typeof modes>('normal')
  const viewport = useSyncExternalStore(watchViewport,viewportDevice)
  const [chosenDevice,setDevice] = useState<keyof typeof devices>()
  const device = chosenDevice ?? viewport
  const [chosen,setChosen] = useState<number>()
  const rows = catalogueRows(data,{...block,...draft})
  const selected = rows.find(row => row.id === chosen) ?? rows[0]
  const columns = selected?.fact?.columns.slice(0,mode === 'single' ? 1 : undefined)
  const cover = (row:typeof rows[number]) => mode === 'missing' && row.id === selected?.id ? undefined : row.image
  const grid = isProductGrid(draft.variant) ? draft.variant : undefined
  const gallery = !!grid || (leadGallery || draft.variant === 'gallery') && rows.some(cover)
  const categories = grid === 'categoryFourCol' && data.categoryAccess ? catalogueTree(data.categories) : undefined
  const references = selected ? [
    ...(!block.hidden ? [(page.role === 'home' ? '首页' : page.title) + '（本页草稿）'] : []),
    ...selected.references, ...(data.publicDirectory ? ['产品与服务目录',selected.entryKind === 'service' ? '服务详情' : '产品详情'] : []),
  ] : []
  const maintenance = data.editProducts && <a className={viewport === 'phone' ? undefined : s.devicePreview}
    href={productWorkspaceHref(data.siteId, data.locale)}
    target="_blank" rel="noopener noreferrer"><SymbolIcon name="inventory_2"/>维护档案</a>
  return <Dialog title="产品展示" size="preview" close={close} actions={<>
    <div className={s.pickerCrumbs}><span>工作台</span><b>{siteName}</b>
      <em className={d.page}>{page.role === 'home' ? '首页' : page.title}</em>
    </div>
    <div className={s.pageOps + ' ' + d.actions}>
      {viewport !== 'phone' && maintenance}
      <button type="button" className={s.saveDraft} onClick={() => { patch(draft); close() }}><SymbolIcon name="save"/>应用到草稿</button>
    </div>
  </>}>
    <div className={s.pickerMast}><StudioHeader leave={false}/></div>
    <div className={d.grid}>
      <div className={d.stack}>
        <section className={d.panel}>
          <div className={d.head}>
            <h3>展示预览</h3>
            <div className={d.segment} role="group" aria-label="预览设备">
              {(Object.keys(devices) as (keyof typeof devices)[]).map(key => {
                return <button type="button" key={key} aria-label={{desktop:'电脑',tablet:'平板',phone:'手机'}[key]}
                  aria-pressed={key === device} onClick={() => setDevice(key)}><SymbolIcon name={devices[key]}/></button>
              })}
            </div>
          </div>
          <div className={d.stage} data-device={device}>
            <div className={d.paper}>
              <h2>{block.title}</h2>
              {rows.length ? <div className={d.cards} data-gallery={gallery} data-product-layout={grid}>
                {rows.map((row,index) => {
                  const image = gallery && cover(row)
                  const phone = image && device === 'phone' ? image.phone : undefined
                  return <article key={row.id}>
                    {grid && !image && <div className={d.placeholder}>{row.code || <span aria-hidden="true">{String(index+1).padStart(2,'0')}</span>}</div>}
                    {image && <img alt={image.alt} src={image.src} referrerPolicy="no-referrer" style={{
                      objectPosition:((phone?.focalX ?? image.focalX ?? .5) * 100) + '% ' +
                        ((phone?.focalY ?? image.focalY ?? .5) * 100) + '%',
                    }}/>}
                    <div>
                      <small>{categories?.get(Number(row.category))?.category.name || row.applications.find(item => item.label)?.label || (row.entryKind === 'service' ? '服务' : '产品')}</small>
                      <h3>{row.name}</h3>
                      <button type="button" className={s.action} onClick={() => {setChosen(row.id);setMode('normal')}}
                        aria-pressed={row.id === selected?.id}>查看档案</button>
                    </div>
                  </article>
                })}
              </div> : <small>没有符合条件的已发布档案，访客页将收起本区块。</small>}
            </div>
          </div>
          <div className={d.tools}><span><SymbolIcon name="visibility"/>预演状态</span>
            <div className={d.segment} role="group" aria-label="预演状态">
              {(Object.keys(modes) as (keyof typeof modes)[]).map(key => <button type="button" key={key}
                aria-pressed={key === mode}
                disabled={key === 'single' && !selected?.fact || key === 'withdrawn' && !selected?.documentCount}
                onClick={() => setMode(key)}>{modes[key]}</button>)}
            </div>
          </div>
        </section>
        <section className={d.panel}>
          <div className={d.head}><h3>产品与服务档案</h3>
            {viewport === 'phone' && maintenance}
            {selected && <a href={productWorkspaceHref(data.siteId, data.locale, selected.id)}
              target="_blank" rel="noopener noreferrer">打开档案</a>}
          </div>
          {selected ? <>
            <div className={d.details}>
              <div><small>当前选中</small><strong>{selected.name}</strong>
                {selected.documentCount != null && <small>{mode === 'withdrawn' && selected.documentCount
                  ? '预演中已撤回资料' : selected.documentCount ? '可下载资料 ' + selected.documentCount + ' 份' : '暂无可下载资料'}</small>}
              </div>
              <div>{columns?.length ? columns.map(cell => <div key={cell.code}>
                <small>{selected.fact?.label} · {cell.code}</small><strong>{cell.value ?? '未提供'}</strong>
              </div>) : <><small>{selected.code ? '系列编码' : '档案类型'}</small>
                <strong>{selected.code || (selected.entryKind === 'service' ? '服务' : '产品')}</strong></>}</div>
              <div><small>引用位置</small><div className={s.row}>
                {references.map((label,i) => <span className={s.status} key={i}>{label}</span>)}
              </div></div>
            </div>
            <div className={d.lock}><SymbolIcon name="lock"/>档案信息只读。当前草稿和可查看的公开内容中，共有 {references.length} 处引用。</div>
          </> : <p className={d.lock}>请调整筛选条件，或打开本站档案核对发布状态。</p>}
        </section>
      </div>
      <section className={d.panel}>
        <div className={d.head}><h3>内容与版式</h3><span className={s.status}>本站草稿</span></div>
        <div className={d.fields}>
          <div className={d.source}>内容来源<span><SymbolIcon name="inventory_2"/>本站产品与服务档案</span></div>
          <Rules preview data={data} block={{...block,...draft}} leadGallery={leadGallery}
            patch={changes => {setMode('normal');edit({...draft,...changes})}}/>
          <Notice>只调整本区块的展示规则，中英文共用。预演状态不会保存。</Notice>
        </div>
      </section>
    </div>
  </Dialog>
}

export function CatalogueFields({source,...props}: Omit<Props,'data'> & {
  page:PageSummary; source:NonNullable<ReturnType<typeof useCatalogueSource>>
}) {
  const [draft,setDraft] = useState<CatalogueRule>()
  const {data} = source
  if (!data) return data === null ? <Notice tone="warning">暂时无法读取本站档案。
    <button type="button" onClick={source.reload}>重新读取</button>
  </Notice> : <small role="status">正在读取本站档案…</small>
  const count = catalogueRows(data,props.block).length
  function close() {
    source.discard()
    setDraft(undefined)
  }
  return <>
    <Rules {...props} data={data} patch={changes => {source.discard();props.patch(changes)}}/>
    <small role="status">{count ? '按当前规则展示 ' + count + ' 项。' : '没有匹配的已发布档案，访客页将收起本区块。'}</small>
    <button type="button" data-field="catalogView" onClick={() => setDraft(source.resume(props.block))}><SymbolIcon name="visibility"/>展示预演与档案</button>
    <button type="button" className={s.action} onClick={source.reload}>刷新来源</button>
    {draft && <DisplayDialog {...props} data={data} siteName={source.siteName} draft={draft} close={close}
      edit={next => {source.remember(props.block,next);setDraft(next)}}/>}
  </>
}

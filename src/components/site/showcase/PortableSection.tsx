import React from 'react'
import type { Locale } from '../../../lib/design/public-model'
import type { DisplayRow } from '../../../lib/design/showcase'
import { specificationLink } from '../../../lib/design/portable-sections'
import { SearchForm } from '../Directory'
import { technicalRows } from '../Comparison'
import { isPublicPath } from '../links'
import { emptySection } from './visibility'
import { documentLabels } from '../document-labels'

export function PortableSection({main,lang,preview}:{main:DisplayRow;lang:Locale;preview?:boolean}) {
  const {binding,view,lead,key,title,body} = main
  const en = lang==='en'
  const Title = lead ? 'h1' : 'h2'
  if (!preview && emptySection(main)) return null
  if (view.kind==='usageFinder') {
    return <section className="hyb-wrap hy-portable" data-view={view.kind} data-block-key={key} aria-label={title} id={binding.anchor}>
      <Title data-field="title">{title}</Title>
      {body && <p data-field="body">{body}</p>}
      <SearchForm lang={lang} search={binding.finder ?? {action:'',disabledReason:en?'Preview':'编辑预览'}}/>
    </section>
  }
  if (view.kind==='honorsCredentials') {
    const rows=binding.credentials
    return <section className="hyb-wrap hy-portable" data-view={view.kind} data-layout={view.sectionVariant}
      data-block-key={key} aria-label={title} id={binding.anchor}>
      <Title data-field="title">{title}</Title>
      {body && <p data-field="body">{body}</p>}
      {rows?.length ? <ul>{rows.map(row=><li key={row.id}>
        <strong>{row.title}</strong><small>{row.issuer} · {row.certCode}</small>
        <small>{row.issuedAt}{row.validUntil && ' – '+row.validUntil}</small>
        {row.term==='historical' && <small>{en?'Expired · historical record':'已到期，仅作历史记录'}</small>}
      </li>)}</ul> : <p>{en?'Check certificate status and expiry dates.':'请核对资质的公开状态和有效期，无可用记录时前台自动隐藏。'}</p>}
    </section>
  }
  const spec = binding.specification
  const library = !preview && isPublicPath(binding.documentLibrary) ? binding.documentLibrary : undefined
  const search = view.kind==='resourceSearch'
  const sheet = spec?.sheet
  const product = !preview && isPublicPath(spec?.href) ? spec.href : undefined
  return <section className="hyb-wrap hy-portable" data-view={view.kind} data-layout={view.sectionVariant}
    data-block-key={key} aria-label={title} id={binding.anchor}>
    <Title data-field="title">{title}</Title>
    {body && <p data-field="body">{body}</p>}
    {search ? <>
      {view.sectionVariant!=='categoryEntryCards' && <form role="search" aria-label={title} method="get" action={library} aria-disabled={!library || undefined}>
        {en && <input type="hidden" name="lang" value="en"/>}
        <input type="search" name="q" maxLength={120} autoComplete="off" enterKeyHint="search"
          disabled={!library} aria-label={title} placeholder={en ? 'Document name or code' : '输入资料名称或编号'}/>
        <button type="submit" disabled={!library}>{en ? 'Search' : '搜索资料'}</button>
      </form>}
      <nav aria-label={en ? 'Document categories' : '资料分类'}>
        {view.docCategories?.map(type=><a key={type} aria-disabled={!library || undefined}
          href={library ? library+'?'+(en?'lang=en&':'')+'type='+type : undefined}>
          {documentLabels[type][lang]} <span aria-hidden="true">↗</span>
        </a>)}
      </nav>
    </> : spec && sheet ? <>
      {view.sectionVariant==='fullMatrixLink' ? <p>{spec.name} · {sheet.title} · {sheet.version}</p> :
      <div className="hy-portable-scroll" tabIndex={0} role="region" aria-label={sheet.title}>
        <table data-sheet-id={sheet.id} data-version={sheet.version}>
          <caption>{spec.name} · {sheet.title} · {sheet.version}</caption>
          <thead><tr><th scope="col">{en?'Property':'检验项目'}</th>
            {sheet.columns.map(col=><th scope="col" key={col.id} data-column-id={col.id}>{col.label}</th>)}
          </tr></thead>
          <tbody>{technicalRows(sheet,sheet.columns).map(row=><tr key={row.id} data-comparison-state={row.state}>
            <th scope="row">{row.name}
              {row.state==='incomparable' && <small>{en?'Not directly comparable':'不可直接比较'}</small>}
            </th>
            {sheet.columns.map(({id},i)=>{
              const cell=row.cells[i]
              const value=cell && cell.operator!=='missing' && cell.raw.trim()
              return <td key={id} data-column-id={id}>
                {value && cell ? <>
                  <bdi>{cell.raw}</bdi>{cell.unit && !value.endsWith(cell.unit) && ' '+cell.unit}
                  <small>{[cell.method,cell.version,cell.condition,cell.scope,cell.specimen].filter(Boolean).join(' · ')}</small>
                  {cell.pending && <small>{en?'Limit pending review':'限值待核'}</small>}
                </> : '—'}
              </td>
            })}
          </tr>)}</tbody>
        </table>
      </div>}
      {product && (sheet.columns.length<=2
        ? <a href={specificationLink(product,sheet)}>{en?'View product specifications':'查看完整产品参数'} ↗</a>
        : <nav aria-label={en?'Product specifications':'完整产品参数'}>{[0,2].map(start=>
          <a key={start} href={specificationLink(product,sheet,start)}>
            {sheet.columns.slice(start,start+2).map(col=>col.label).join(' / ')} ↗
          </a>)}</nav>)}
    </> : <p>{en?'Choose an approved specification sheet.':'请选择已核准的技术指标表。'}</p>}
  </section>
}

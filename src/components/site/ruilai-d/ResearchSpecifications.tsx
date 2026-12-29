import React from 'react'
import type { ResearchProduct } from '../../../lib/site/ruilai-corporate'
import { designs, formulaLabel, Molecule, Tag } from './CatalogueParts'
import type { ViewProps } from './CorporateParts'
import { Action } from './HomeParts'
import { Threads } from './Icon'
import { ComparisonTable, forProduct, Related, SectionHead, structure, Tabs, type LibraryView } from './ResearchParts'

function Sheet({v,product}:{v:LibraryView;product:ResearchProduct}) {
  const {t,en} = v
  if (product.form || !product.sheets.length) return null
  return <section className="pad tx-current">
    {product.sheets.map(sheet=><div key={sheet.id}>
      {sheet.columns.map(column=><ComparisonTable key={column.id} caption={[sheet.title,sheet.version,column.label].join('　 /　 ')}
        headers={en?['Property','Unit','Value','Test method']:['指标','单位','约定范围','检验方法']}
        rows={sheet.rows.map(row=>{
          const cell = row.cells.find(entry=>entry.columnId===column.id)
          return [row.name,cell?.unit || '—',!cell || cell.pending ? t('待核','Pending') : cell.raw || '—',
            cell ? [cell.method,cell.version,cell.scope,cell.specimen,cell.condition].filter(Boolean).join(' · ') || '—' : '—']
        })}/>)}
    </div>)}
  </section>
}

function Identity({v}:{v:LibraryView}) {
  const {t,preview,selected,links,files,to,contact,base} = v
  if (!selected && !preview) return <section className="pad section"><div className="ui-notice">
    {t('先选择产品，再核对适用品级、资料版本和计量单位。','Choose a product, then check the grade, document version and units.')}
  </div></section>
  const solid = preview || !!selected && links.solid===selected.href
  const index = preview ? 0 : structure(v,selected)
  const name = preview?t('固酐','Solid maleic anhydride'):selected?.title ?? ''
  const identity = preview ? {name:t('顺酐','Maleic anhydride'),cas:designs[0].cas,formula:designs[0].formula}:selected?.substance
  const available = selected && files.some(file=>file.category==='tds' &&
    file.scope.some(item=>item.id===selected.id && item.form===selected.form && item.href))
  const label = solid ? t('固态顺酐','Solid maleic anhydride') : identity?.name
  return <>
    <section className="pad section tx-solid">
      <figure>
        {index>=0 ? <Molecule index={index}/> : identity?.formula && <strong>{formulaLabel(identity.formula)}</strong>}
        {index>=0 && index!==3 && <figcaption>{solid?t('顺酐','Maleic anhydride'):name}　/　{t('化学结构','Chemical structure')}</figcaption>}
      </figure>
      <article><Tag a={name} b={label}/><h2>{name}</h2>
        {identity && <div className="tx-id">
          {identity.cas && <>CAS　{identity.cas} </>}{identity.formula && <span>{formulaLabel(identity.formula)}</span>}
        </div>}
        <p>{solid && (preview || selected?.produced) && t('瑞来已产出固酐。','Ruilai has produced solid maleic anhydride. ')}
          {solid?t('查阅规格时，请确认文件适用于固态顺酐，并核对品级和版本。','Confirm that the specification covers solid maleic anhydride and check the grade and version.'):
            t('请核对适用品级、资料版本和计量单位。','Check the grade, document version and units.')}</p>
        {!available && <div className="ui-notice">
          {t('当前暂无可公开查阅的'+name+'规格原件。具体指标请以对应的有效文件为准。',
            'No public original is available for '+name+'. Refer to the applicable document for specifications.')}
        </div>}
        <div className="tx-action">
          {available?<Action link={to(t('查看规格书','View specifications'),forProduct(base,selected,'tds'))} button arrow/>:
            <Action id="rd-origin-specification" link={to(t('咨询'+name+'规格','Ask about specifications'),forProduct(contact,selected,'tds'))} button arrow/>}
          <Action link={to(t('查看'+name+'档案','View product profile'),selected?.href)}/>
        </div>
      </article>
    </section>
    {selected && <Sheet v={v} product={selected}/>}
  </>
}

export function Specifications({data,v}:ViewProps & {v:LibraryView}) {
  const {part,t,to,en,pageHref} = data
  const lead = part('rd27-lead'),example = part('rd27-example')
  const chosen = v.requested ? v : {...v,selected:v.products.find(item=>item.href===v.links.solid) ?? v.selected}
  return <>
    {lead && <section className="pad ui-lead fit" {...lead.props}><Threads/>
      <article><Tag a={t('技术与质量','Technology and quality')} b={t('产品规格','Product specifications')}/>
        <h1 className="hd">{lead.title}<i/></h1>{lead.body && <p>{lead.body}</p>}
      </article>
    </section>}
    <Tabs v={chosen} spec/><Identity v={chosen}/>
    {example && <section className="pad section tx-specdemo tx-wash" {...example.props}>
      <SectionHead a={t('阅读示例','Reading example')} b={example.title}/>
      <ComparisonTable caption={t('虚构样品 Ω　/　与瑞来产品无关','Fictional sample Ω / Unrelated to Ruilai products')}
        headers={en?['Property','Unit','Agreed range','Test method']:['指标','单位','约定范围','检验方法']}
        rows={en?[['Length','mm','8 to 10','Example 01'],['Mass','g','At least 12','Example 02'],['Time','s','At most 20','Example 03']]:
          [['长度','mm','8 至 10','示例方法 01'],['质量','g','不低于 12','示例方法 02'],['时间','s','不超过 20','示例方法 03']]}/>
      {example.body && <p>{example.body}</p>}
      <Action link={to(t('技术专题　/　从指标到依据','Technical feature / From properties to evidence'),pageHref('RD25'))} arrow/>
    </section>}
    <Related v={chosen} spec/>
  </>
}

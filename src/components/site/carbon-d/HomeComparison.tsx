import React from 'react'
import type { PublicCell } from '../../../lib/site/materials/technical-contract'
import { technicalRows } from '../Comparison'
import { visibleLink } from '../links'
import { carbonAsset } from './assets'
import { applicationPair, columnUse, sheetLink, useArt, type Column } from './detail-model'
import { Action, Go, Icon, Photo, type HomePart, type HomeView } from './HomeParts'
import type { CarbonFeature } from './model'

type Rows = ReturnType<typeof technicalRows>

function Heading({view,feature,column}:{view:HomeView;feature:CarbonFeature;column:Column}) {
  const {t,lang,to} = view
  const {sheet,samples,href} = feature
  const kind = columnUse(column,sheet.id,samples)
  // C-M16 is the R14 electrode-use plate, not the photo of an individual
  // sieve fraction. Other photos must belong to this exact sheet and column.
  const plate = sheet.id === 'r14-needle-coke' && kind === 'electrode' ? carbonAsset('C-M16') : undefined
  const photo = plate ? {src:plate,alt:t('煅后电极焦','Calcined electrode coke')} :
    samples.find(sample => sample.sheetId === sheet.id && sample.columnId === column.id && sample.image)?.image
  const title = kind ? useArt[kind][lang] : column.label
  const purpose = kind === 'electrode' ? t('电极本体用','Electrode body') : t('螺纹接头用','Threaded nipple')
  const link = to(title,sheetLink(href,sheet,[column]))
  return <th scope="col" data-column-id={column.id}>
    <Go link={link}><div className="material row">
      {photo && <div className="plate">
        <Photo image={photo} slot={false}/>
      </div>}
      <span>{title}<small>{purpose}</small></span>
      {visibleLink(link) && <Icon/>}
    </div></Go>
  </th>
}

function Limit({cell,view,showUnit,showCondition}:{cell?:PublicCell;view:HomeView;showUnit:boolean;showCondition:boolean}) {
  const {t} = view
  const method = cell && [cell.method,cell.version].filter(Boolean).join(' · ')
  return <>
    {cell && cell.operator !== 'missing'
      ? <bdi title={method}>{cell.raw}</bdi>
      : <small>{t('未提供','Not provided')}</small>}
    {showUnit && cell?.unit && !cell.raw.trimEnd().endsWith(cell.unit) && <small>{cell.unit}</small>}
    {showCondition && cell?.condition && <small>{cell.condition}</small>}
    {cell?.pending && <small>{t('限值待核','Limit pending review')}</small>}
  </>
}

function Matrix({view,feature,columns,rows}:{view:HomeView;feature:CarbonFeature;columns:Column[];rows:Rows}) {
  const {t} = view
  const differences = rows.filter(row => row.state === 'different')
  const comparable = rows.some(row => row.state === 'different' || row.state === 'same')
  return <>
    <table aria-label={feature.sheet.title} data-sheet-id={feature.sheet.id} data-version={feature.sheet.version}>
      <thead><tr>
        <th scope="col">{t('检验项目','Property')}</th>
        {columns.map(column => <Heading key={column.id} column={column} view={view} feature={feature}/>)}
      </tr></thead>
      <tbody>{rows.map(row => {
        const [first,second] = row.cells
        const common = first?.unit === second?.unit
        const sameMethod = first?.methodId === second?.methodId && first?.version === second?.version &&
          first?.method === second?.method && first?.condition === second?.condition &&
          first?.specimen === second?.specimen && first?.scope === second?.scope
        return <tr key={row.id} data-row-id={row.id} data-comparison-state={row.state}>
          <th scope="row">{row.name}
            {common && first?.unit && <small>{first.unit}</small>}
            {sameMethod && row.state !== 'different' && first?.condition && <small className="condition">{first.condition}</small>}
            {row.state === 'incomparable' && <small className="condition">{t('不可直接比较','Not directly comparable')}</small>}
          </th>
          {columns.map((column,i) => {
            const cell = row.cells[i]
            return <td key={column.id} data-column-id={column.id} data-method={cell?.method}
              data-method-version={cell?.version}>
              <Limit view={view} cell={cell} showUnit={!common} showCondition={!sameMethod}/>
            </td>
          })}
        </tr>
      })}</tbody>
    </table>
    {!differences.length && <p role="status" className="only-differences">
      {comparable ? t('可直接比较的限值中没有差异。','No differences among comparable values.')
        : t('暂无可直接比较的指标。','No directly comparable specifications.')}
    </p>}
  </>
}

function Table({view,entry}:{view:HomeView;entry:HomePart}) {
  const {feature,to,t,links,en} = view
  const columns = feature ? applicationPair(feature.sheet,feature.samples) : []
  const rows = feature && columns.length === 2 ? technicalRows(feature.sheet,columns) : []
  const full = feature && rows.length ? sheetLink(feature.href,feature.sheet,columns) : links.downloads
  const conditions = rows.flatMap(row => {
    const first = row.cells[0]
    return row.state === 'different' && first?.condition ? [{id:row.id,name:row.name,cell:first}] : []
  })
  return <article {...entry.props}>
    <div className="bar flex">
      <h2>{entry.title}</h2>
      {!!rows.length && <div className="switch row" role="radiogroup" aria-label={entry.title}>
        <label><input type="radio" name="cd-view" value="diff" defaultChecked/><span>{t('只看差异','Differences')}</span></label>
        <label><input type="radio" name="cd-view" value="all"/><span>{en ? 'All ' + rows.length : '全部 ' + rows.length + ' 项'}</span></label>
      </div>}
    </div>
    {feature && rows.length ? <>
      <Matrix view={view} feature={feature} columns={columns} rows={rows}/>
      <p className="fine">{entry.body}
        {conditions.map(({id,name,cell}) => <React.Fragment key={id}>
          <br className="mob"/>{en && ' '}<span title={[cell.method,cell.version].filter(Boolean).join(' · ')}>
            {name}{t('试验条件为 ',' · ')}{cell.condition}{t('。','.')}
          </span>
        </React.Fragment>)}
      </p>
    </> : <p role="status">{t('暂无可直接比较的指标。','No directly comparable specifications.')}</p>}
    <div className="flex data">
      <Action link={to(t('查看完整检验表','Full test tables'),full)} icon="doc"/>
      <Action link={to(t('选型咨询','Ask an expert'),links.sales ?? links.contact)} button/>
    </div>
  </article>
}

export function HomeComparison({view}:{view:HomeView}) {
  const {part,t,links,preview} = view
  const entry = part('cd-compare')
  if (!entry || !preview && !links.products && !view.feature) return null
  const furnace = part('cd-steel')?.binding.image
  return <section className="compare pad">
    {furnace && <div className="desk furnace fit">
      <Photo image={furnace} slot={false}/><div className="fade bleed"/>
      <span>{t('冶炼行业影像','Steel industry')}</span>
    </div>}
    <Table entry={entry} view={view}/>
  </section>
}

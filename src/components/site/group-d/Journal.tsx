import React from 'react'
import { Play } from 'lucide-react'
import type { PublicFootage } from '../../../lib/builder/footage-contract'
import { journalTemplates } from '../../../lib/design/group-journal'
import { groupAsset } from '../../../lib/design/group-layout'
import type { BlockBinding, Locale, PortalLink, PortalPageProps } from '../../../lib/design/public-model'
import { records, words } from '../../../lib/design/text'
import type { IndustryEntry } from '../roles/models'
import { PublicFigure } from '../builder-primitives'
import { isPublicPath } from '../links'
import { Eyebrow, Heading, Icon, Photo, homeParts } from './HomeParts'
import { archiveHref, IssueDetail, IssueIndex, IssueIntro, publicIssue, type JournalQuery } from './JournalIssues'
import { JournalAlbum, JournalPlayer, type JournalStill } from './JournalMedia'
import type { GroupView } from './model'

type Fields = Pick<PortalPageProps,'lang'|'page'|'bindings'>
type Props = Fields & {
  siteId:number; siteSlug:string; pageId:number; entry:Extract<IndustryEntry,{kind:'journal'}>
  query:JournalQuery; footage:PublicFootage[]; contact?:PortalLink
  // The public route owns the styled player. Studio and signed previews share only the journal views.
  IssueMedia:React.ComponentType<{entries:readonly PublicFootage[];locale:Locale}>
}
type Part = {title:string;body:string;image?:BlockBinding['image']}
type Film = {
  id:string; title:string; description:string; photos:JournalStill[]; cover?:BlockBinding['image']
  source?:string; captions?:string; poster?:string; period?:string; summary?:string
}
type ArchiveView = Fields & {root?:string;entry?:Props['entry'];films?:Film[];query?:JournalQuery}

// Managed archive pages have a title and summary instead of ordinary blocks.
// A selected native layout owns every slot, including hidden and lapsed ones.
function archiveParts({lang,page,bindings}:Fields) {
  const template = journalTemplates.find(t => t.lang === lang && t.slug === 'journal')
  const managed = !page.group && !page.layout.length
  const rows = records(page.layout)
  return (key:string):Part|undefined => {
    const art = template?.sections.find(section => section.key === key)
    if (!art) return
    if (managed) {
      const src = groupAsset(art.asset)
      return {title:art.title,body:art.body ?? '',image:src && art.alt ? {src,alt:art.alt} : undefined}
    }
    const block = rows.find(row => row.blockKey === key && row.blockType === 'intro' && row.hidden !== true)
    if (!block || !words(block.title)) return
    return {title:words(block.title),body:words(block.body),image:bindings?.[key]?.image}
  }
}

function editorialFilms(part:ReturnType<typeof archiveParts>):Film[] {
  const film = part('gd13-film'), world = part('gd13-world')
  const photos:JournalStill[] = []
  for (let i=0;i<6;i++) {
    const key = 'gd13-still-'+i
    const row = part(key)
    if (row?.image) photos.push({key,image:row.image,title:row.title,time:row.body})
  }
  return [
    ...(film ? [{id:'archive',title:film.title,description:film.body,photos,cover:film.image,period:'2020'}] : []),
    ...(world ? [{id:'world',title:world.title,description:world.body,photos:[],period:'2020',summary:world.body}] : []),
  ]
}

const publicPhoto = (src:string|null):src is string => isPublicPath(src) && /^\/api\/media\/file\/[^?#/]+$/.test(src)

// The archive title and year do not identify uploaded footage. Playback,
// captions and thumbnails all come from one current page-scoped release.
function releasedFilms(rows:PublicFootage[],siteId:number,pageId:number,lang:Locale):Film[] {
  return rows.map(row => {
    const prefix = ['/api/footage',siteId,lang,pageId,row.id,''].join('/')
    const source = row.video?.startsWith(prefix) && /^[1-9]\d*\/video$/.test(row.video.slice(prefix.length))
      ? row.video : undefined
    const captions = source && row.captions === source.slice(0,-5)+'captions' ? row.captions : undefined
    const photos = row.photos.flatMap(photo => publicPhoto(photo.src) ?
      [{key:'photo-'+photo.id,image:{src:photo.src,alt:photo.alt},title:photo.caption || photo.alt}] : [])
    const cover = photos.find(item => item.key === 'photo-'+row.coverId)?.image ?? photos[0]?.image
    const poster = publicPhoto(row.poster) ? row.poster : undefined
    return {id:String(row.id),title:row.title,description:row.transcript,source,captions,poster,photos,
      cover:poster ? {src:poster,alt:row.title} : cover}
  })
}

function Stills({film,en,all=false,preview=false}:{film:Film;en:boolean;all?:boolean;preview?:boolean}) {
  const photos = all ? film.photos : film.id === 'archive' ?
    film.photos.filter(photo => ['gd13-still-2','gd13-still-4','gd13-still-5'].includes(photo.key)) :
    film.photos.slice(0,3)
  if (!photos.length) return null
  return <section className="pad md-sec md-frames" id="film-stills">
    <div className="flex">
      <Heading name="FILM STILLS" title={en ? 'Archive stills' : '影片选帧'}/>
      <small className="desk">{en ? film.title : '《'+film.title+'》'}{film.period && '　 / 　'+film.period}</small>
    </div>
    <JournalAlbum key={film.id} photos={photos} title={film.title} en={en} preview={preview}/>
  </section>
}

function FilmList({films,en,root,more=false}:{films:Film[];en:boolean;root?:string;more?:boolean}) {
  const list = more ? films.slice(1) : films
  if (!list.length) return null
  const period = list.every(film => film.period === '2020')
  const heading = !period ? en ? 'Film archive' : '影像中心' :
    more ? en ? 'More from 2020' : '同年影像' : en ? '2020 archive' : '2020 年档案'
  return <section className="pad md-sec md-split ivory">
    <article>
      <Heading name={more ? 'ALSO IN THE ARCHIVE' : 'FILM INDEX'} title={heading}/>
      {!more && period && <p>{en ? 'Historical images from 2020.' : '画面为当年官网影像资料，早于新碳材料园区试运行。'}</p>}
    </article>
    <div className="md-lines">{list.map((film,i) =>
      <a key={film.id} href={root ? archiveHref(root,en,{view:'films',film:film.id}) : undefined}>
        <em>{more && film.period ? film.period : String(i+1).padStart(2,'0')}</em>
        <div><h3>{film.title}</h3>{film.summary ? <p>{film.summary}</p> :
          film.id === 'archive' && <p>{en ? 'Approx. 2 min 7 sec' : '一线岗位纪实　 / 　约 2 分 7 秒'}</p>}</div>
        {root && <Icon/>}
      </a>)}</div>
  </section>
}

function FilmDetail({film,films,en,root}:{film?:Film;films:Film[];en:boolean;root:string}) {
  const album = !!film && !film.description && !film.source && !!film.photos.length
  return <>
    {film && album ? <JournalAlbum key={film.id} photos={film.photos} title={film.title} en={en} standalone/> :
      <section className="pad md-film night md-sec" data-group-state={film?.source ? 'GD58' : 'GD75'}>
        <Eyebrow>FILM ARCHIVE{film?.period && '　/　'+film.period}</Eyebrow>
        <h1>{film?.title || (en ? 'Film archive' : '影像中心')}</h1>
        {film ? <JournalPlayer key={film.source ?? film.id} title={film.title} en={en} source={film.source}
          captions={film.captions} poster={film.poster} description={film.description} hasPhotos={!!film.photos.length}
          reload={archiveHref(root,en,{view:'films',film:film.id})}/> :
          <div className="md-fail" role="status">
            <h2>{en ? 'Video unavailable' : '影片暂时无法播放'}</h2>
            <a className="link" href={archiveHref(root,en,{view:'films'})}>{en ? 'Film archive' : '浏览影像中心'}<Icon type="arrow"/></a>
          </div>}
        {!!film?.description && <div className="md-filminfo" id="film-description" tabIndex={-1}>
          <p>{film.description}</p>
          {film.period && <small>{en ? '2020 film archive' : '2020 年官网影像档案'}<br/>
            {en ? 'Historical footage' : '片中生产区为历史画面'}</small>}
        </div>}
      </section>}
    {film && !album && <Stills film={film} en={en} all/>}
    <FilmList films={films} en={en} root={root}/>
  </>
}

function Archives(props:ArchiveView) {
  const {lang,page,root,entry,query} = props
  const en = lang === 'en'
  const part = archiveParts(props)
  const films = props.films?.length ? props.films : editorialFilms(part)
  const selected = query?.film
  if (root && selected !== undefined) {
    return <FilmDetail film={films.find(row => row.id === selected)} films={films} en={en} root={root}/>
  }
  const center = query?.view === 'films'
  const first = films[0]
  const main = part('gd13-lead'), archive = part('gd13-archive'), journal = part('gd13-print')
  const lead = center ? archive : main
  const image = center ? first?.cover : main?.image
  const issue = root && entry ? entry.data.entries.find(row => publicIssue(row,root,en)) : undefined
  const intro = <IssueIntro issue={issue} root={root} en={en} title={issue?.journal || journal?.title ||
    (en ? 'Hengyuan Journal' : '恒源期刊')} body={issue?.summary || journal?.body}/>
  const heading = center ? lead?.title || (en ? 'Film archive' : '影像中心') : page.group && lead ? lead.title : page.title
  const summary = center || page.group ? lead?.body : page.description
  const historical = image?.src === groupAsset(center ? 'G-M14' : 'G-M13')
  return <>
    <section className="md-archivelead pad fit night" data-block-key={center ? 'gd13-archive' : 'gd13-lead'}>
      <Photo image={image} lead/>
      <article><Eyebrow>{page.eyebrow || 'HENGYUAN ARCHIVES'}</Eyebrow>
        <h1>{heading}</h1>{summary && <p>{summary}</p>}
      </article>
      {historical && <small>{en ? '2020　/　Film still' : '2020　/　官网影像档案'}</small>}
    </section>
    {center ? <FilmList films={films} en={en} root={root}/> : intro}
    {!center && first && <section className="pad md-sec md-trailer ivory" data-block-key="gd13-film">
      <article><Heading name="ON FILM" title={first.title}/>
        {first.description && <p>{first.description}</p>}
        {root && <a className="link" href={archiveHref(root,en,{view:'films'})}>
          {en ? 'Film archive' : '查阅影像档案'}<Icon type="arrow"/>
        </a>}
      </article>
      {first.cover && <a className="md-poster" href={root ? archiveHref(root,en,{view:'films',film:first.id}) : undefined}
        aria-label={first.title}>
        <Photo image={first.cover}/>
        {(first.source || first.id === 'archive') && <span className="md-duration">
          {first.source && <Play className="ic" fill="currentColor" aria-hidden="true"/>}{first.id === 'archive' && '02:07'}
        </span>}
      </a>}
    </section>}
    {first && <Stills film={first} en={en} preview={!root}/>}
    {center ? intro : <FilmList films={films} en={en} root={root} more/>}
  </>
}

export function JournalPreview(view:GroupView) {
  if (view.scene === 'GD59') {
    const get = homeParts(view)
    const photos = view.blocks.flatMap(({key}) => {
      const row = get(key)
      if (!/^gd59-[1-4]$/.test(key) || !row?.binding.image) return []
      return [{key,title:row.title,image:row.binding.image,location:row.body,
        action:view.preview ? undefined : row.binding.action}]
    })
    return <div className="gd-journal"><JournalAlbum photos={photos} title={get('gd59-lead')?.title || view.page.title}
      en={view.lang === 'en'} standalone preview={view.preview}/></div>
  }
  return <div className="gd-journal"><Archives {...view}/></div>
}

// The signed projection already contains authorized preview labels and image
// grants. Never resolve a candidate's file or report against the live site.
export function JournalArchivePreview({page,lang,bindings,archive=false}:Fields & {archive?:boolean}) {
  const en = lang === 'en'
  const rows = page.special
  if (page.state || !rows?.length) return null
  return <div className={en ? 'gd-site en' : 'gd-site'} data-group-design={archive ? en ? 'GD89' : 'GD13' : 'GD55'}>
    <div className="gd-journal">
      {archive && <Archives page={page} lang={lang} bindings={bindings}/>}
      {rows.map((row,i) => <section key={i} className="pad md-sec md-issuetitle">
        <article><Eyebrow>HENGYUAN JOURNAL</Eyebrow>
          {!archive && <><h1>{page.title}</h1>{page.description && <p>{page.description}</p>}</>}
          {row.title && <h2>{row.title}</h2>}
          {row.body && <p>{row.body}</p>}
          {!!row.links.length && <ul>{row.links.map((text,j) => <li key={j}>{text}</li>)}</ul>}
        </article>
        {row.image && <div className="md-cover"><PublicFigure image={row.image} lead/></div>}
      </section>)}
    </div>
  </div>
}

export function GroupJournal({IssueMedia,...props}:Props) {
  const {lang,siteId,siteSlug,pageId,entry,query,contact,footage} = props
  const en = lang === 'en'
  const root = '/sites/'+siteSlug+'/journal'
  const {issue,data} = entry
  if (props.page.state || props.page.group?.preview || issue && !publicIssue(issue,root,en)) return null
  const index = query.view === 'index' || query.view === 'reports' ||
    query.year !== undefined || query.issue !== undefined || query.total !== undefined
  const ctx = {root,en,query,data,contact}
  const films = releasedFilms(footage,siteId,pageId,lang)
  const selected = films.find(f => f.id === query.film)
  const scene = issue ? issue.originals.length ? 'GD55' : 'GD74' : index ? 'GD54' : query.film !== undefined ?
    selected?.source ? 'GD58' : selected?.photos.length && !selected.description ? 'GD59' : 'GD75' :
    query.view === 'films' ? 'GD57' : en ? 'GD89' : 'GD13'
  return <div className={en ? 'gd-site en' : 'gd-site'} data-group-design={scene}>
    <div className="gd-journal">
      {issue ? <IssueDetail {...ctx} issue={issue}/> : index ? <IssueIndex {...ctx}/> :
        <Archives {...props} root={root} films={films}/>}
    </div>
    {issue && !!footage.length && <IssueMedia entries={footage} locale={lang}/>}
  </div>
}

import React from 'react'
import type { PublicFootage } from '../../../lib/builder/footage-contract'
import type { Locale } from '../../../lib/design/public-model'
import type { NewsAlbum } from '../../../lib/site/ruilai-news'
import { Footage } from '../Footage'
import { listingHref } from '../operation-paths'
import { ordinal, Quiet } from './CatalogueParts'
import { appendParams, Back, Break, Label, Paths } from './CorporateParts'
import { Photo } from './HomeParts'
import { Icon } from './Icon'
import { NewsCards, NewsEmpty, type Card, type NewsView } from './NewsParts'
import { TourOverlay } from './TourOverlay'

export function albumHref({path,lang,filters}:NewsView,slug:string) {
  const list = listingHref(path,lang,{...filters,tab:'media'})
  return appendParams(list,{album:slug}) ?? list
}

export function albumCard(view:NewsView,album:NewsAlbum,kind:'index'|'gallery'|'video'):Card {
  const en = view.lang==='en'
  const image = kind==='index' && album.drill ? album.photos[1] : album.cover
  const label = kind==='index' ? en?'Photo gallery':'媒体图库' :
    kind==='video' && album.drill ? en?'Field notes · Drill':'现场图集 · 应急演练' :
    kind==='video' && album.slug==='green-factory' ? en?'Site images · Aerial view':'厂区影像 · 航拍' :
    album.category+(['first-batch','green-factory'].includes(album.slug) ? en?' / Site images':'　 /　厂区影像' : '')
  return {label,image,title:album.title,href:albumHref(view,album.slug),id:'album-'+album.slug}
}

function AlbumTitle({album}:{album:NewsAlbum}) {
  return album.drill ? <Break text={album.title} after="同一场演练的"/> : <>{album.title}</>
}

export function NewsGallery({view,albums}:{view:NewsView;albums:NewsAlbum[]}) {
  const [first,...others] = albums
  const en = view.lang==='en'
  if (!first) return <NewsEmpty {...view}/>
  return <section className="pad cp-film">
    <div className="cp-leadimg fit" id={'album-'+first.slug} data-rd-return>
      <Photo image={first.cover} lead slot={false}/>
      <div className="cp-dim bleed"/>
      <article className="cp-onblack">
        <Label a={en?'Photo story':'纪实图集'} b={String(first.photos.length).padStart(2,'0')+(en?' photos':' 张')}/>
        <h2><AlbumTitle album={first}/></h2>
        <Quiet href={albumHref(view,first.slug)} straight>{en?'Open album':'进入图集'}</Quiet>
      </article>
    </div>
    <NewsCards cards={others.map(album=>albumCard(view,album,'gallery'))}/>
  </section>
}

export function NewsAlbumPage({album,view,photo}:{album:NewsAlbum;view:NewsView;photo:string}) {
  const {lang,path,filters} = view
  const en = lang==='en'
  const url = albumHref(view,album.slug)
  return <section className="pad section cp-album rd-tour">
    <Label a={en?'Photo gallery':'媒体图库'} b={album.category}/>
    <h1><AlbumTitle album={album}/><i className="cp-stop"/></h1>
    {album.intro && <p>{album.intro}</p>}
    <div className="cp-slides">{album.photos.map((shot,i)=>{
      const id = 'shot-'+(i+1)
      const label = (en?'Enlarge ':'放大查看')+shot.title
      return <figure id={id} tabIndex={-1} key={id}>
        <Photo image={shot} lead={i===0} slot={false}/>
        <TourOverlay label={label} zoom preview={false} open={photo===String(i+1)}
          href={appendParams(url,{photo:String(i+1)})} back={url+'#'+id} close={en?'Close':'关闭'}>
          <Photo image={shot} slot={false}/>
        </TourOverlay>
        <figcaption>
          <div className="row"><small>{ordinal(i)}</small><h3>{shot.title}</h3></div>
          {shot.caption && <p>{shot.caption}</p>}
        </figcaption>
      </figure>
    })}</div>
    <div className="flex cp-alback">
      <a className="quiet" href={listingHref(path,lang,filters)+'#album-'+album.slug}><Back/>{en?'Back to gallery':'返回媒体图库'}</a>
      {album.report && <a className="quiet" id={'report-'+album.slug} data-rd-return href={album.report}>
        {album.drill ? en?'Read the drill report':'阅读演练报道' : en?'Read story':'查看报道'}<Icon name="ar"/>
      </a>}
    </div>
  </section>
}

function EmptyVideos({lang,path}:{lang:Locale;path:string}) {
  const en = lang==='en'
  return <section className="pad section cp-blank fit">
    <Paths/>
    <article>
      <span className="circle"><Icon name="play"/></span>
      <h2>{en?'No videos available':'暂无可播放的视频'}</h2>
      <p>{en?'There are no public videos yet. See the gallery or read our news.':'这里暂时没有公开视频。您可以先看现场图集，或从文字报道了解瑞来。'}</p>
      <div className="buttons">
        <a className="cta red" href={listingHref(path,lang,{tab:'media'})}>{en?'Photo gallery':'媒体图库'}<Icon name="ar"/></a>
        <Quiet href={listingHref(path,lang)}>{en?'All news':'全部资讯'}</Quiet>
      </div>
    </article>
  </section>
}

export function NewsVideos({view,entries,albums}:{view:NewsView;entries:PublicFootage[];albums:NewsAlbum[]}) {
  const {lang,path} = view
  const films = entries.filter(row=>row.video || row.transcript.trim())
  return <>
    {!films.some(row=>row.video) && <EmptyVideos lang={lang} path={path}/>}
    <Footage locale={lang} entries={films}/>
    {albums.length>0 && <section className="pad section ui-related">
      <h2 className="hd">{lang==='en'?'Photo stories':'图片报道'}<i/></h2>
      <NewsCards cards={albums.slice(0,2).map(album=>albumCard(view,album,'video'))}/>
    </section>}
  </>
}

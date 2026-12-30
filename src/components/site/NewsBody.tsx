import React from 'react'
import type { Locale } from '../../lib/design/public-model'
import type { PublicNewsBody } from '../../lib/site/news-body'

export function NewsBody({body,lang}:{body:PublicNewsBody;lang:Locale}) {
  const en=lang==='en'
  return <>
    {body.kind==='poster' && !body.images.length && <p role="status">
      {en ? 'The poster is unavailable.' : '海报暂时无法显示。'}
    </p>}
    {body.images.map(({src,alt,width,height,caption},index)=>
      <figure key={src} style={{margin:'1.6em auto',maxWidth:'100%'}}>
        <img src={src} alt={alt} width={width} height={height}
          loading={body.kind==='poster' && index===0 ? 'eager':'lazy'} decoding="async"
          style={{display:'block',margin:'auto',width:'auto',maxWidth:'100%',height:'auto',objectFit:'contain'}}/>
        {caption && <figcaption style={{textAlign:'center',lineHeight:1.65,fontSize:'.85em',marginTop:8}}>{caption}</figcaption>}
      </figure>)}
    {body.originalUrl && <p><a href={body.originalUrl} target="_blank" rel="noopener noreferrer"
      style={{textDecoration:'underline',textUnderlineOffset:4}}>{en ? 'Original article' : '查看原文'}</a></p>}
  </>
}

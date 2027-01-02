'use client'

import React, { useLayoutEffect, useRef, useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import {
  emptyNewsText, newNews, newsCategories, newsSummaryText, newsTranslationLabels,
  type NewsDraft, type NewsEntry, type NewsLibrary, type NewsLocale, type NewsOperation, type NewsText, type NewsVersion,
} from '../../../lib/builder/news-contract'
import { resolveDesign } from '../../../lib/design/resolve'
import { newsDate } from '../../../lib/site/news'
import { groupStories, groupStoryCover, groupStoryOrigin } from '../../../lib/site/group-news'
import { carbonStories, carbonStoryCover, carbonStoryOrigin } from '../../../lib/site/carbon-stories'
import { ruilaiStories, ruilaiStoryCover, ruilaiStoryOrigin } from '../../../lib/site/ruilai-news'
import { listHref } from '../../../lib/site/routes'
import type { SiteContext } from './contracts'
import { same } from './merge'
import {
  articleLink, baseOf, coverFor, fieldNames, names, statusOf, textFields, type NewsWrite,
} from './news-reader'
import { DraftStatus, NewsBodyEditor, NewsCoverPicker } from './NewsDraftTools'
import type { SaveState } from './news-save'
import { Dialog, Notice } from './ui'
import s from './studio.module.css'
import a from './management.module.css'
import n from './news-desk.module.css'

export type Editing = {
  id?:string; locale:NewsLocale; draft:NewsDraft; translation:NewsText; terms:string; path?:string; focusRequest?:number
}
export function startEditing(entry?:NewsEntry,locale:NewsLocale='zh',path?:string):Editing {
  return {id:entry?.id,locale,path,draft:entry?.draft ?? newNews(),
    translation:entry?.translation ?? emptyNewsText(),terms:entry?.terms.join('\n') ?? ''}
}
export function editingChanged(current:Editing,entry?:NewsEntry) {
  const original = startEditing(entry)
  return current.locale === 'zh' ? !same(original.draft,current.draft) :
    !same(original.translation,current.translation) || original.terms !== current.terms
}
type Props = {
  library:NewsLibrary; site:SiteContext; entry?:NewsEntry; value:Editing; locked:boolean
  change:(value:Editing) => void; write:(command:NewsWrite) => void
  review:(operation:NewsOperation) => void; back:() => void; backLabel:string
  getVersions:()=>Promise<NewsVersion[]|undefined>
  saveButton?:React.Ref<HTMLButtonElement>
  saveState?:SaveState; readLatest?:()=>Promise<NewsEntry|undefined>
}
type ArticleProps = {
  body?:NewsDraft['body'];covers:NewsLibrary['covers']
  site:SiteContext; text:NewsText; date:string; eventDate?:string; locale:NewsLocale; cover?:string
}
export function NewsArticle({site,text,date,eventDate,locale,cover,body,covers}:ArticleProps) {
  const design = resolveDesign({designVersion:'v1',themeVersion:site.themeVersion ?? 1,theme:site.theme})
  const surface = design.kind === 'v1' ? design.surfaces[design.tone] : undefined
  const summary = newsSummaryText(text)
  const figures = body?.images.map(img=>({...img,image:covers.find(c=>c.id===img.id && c.revision===img.revision)}))
  return <article className={n.visitor} lang={locale} style={{background:surface?.paper,color:surface?.ink}}>
    <header>
      <p>{[newsDate(date),text.source].filter(Boolean).join(' · ')}</p>
      {text.title && <h2>{text.title}</h2>}
      {summary && <p>{summary}</p>}
    </header>
    {cover && body?.kind!=='poster' && !figures?.some(img=>img.image?.url===cover) &&
      <img src={cover} alt="" referrerPolicy="no-referrer"/>}
    <section>
      {newsDate(eventDate) && <p>{locale === 'en' ? 'Event date: ' : '活动日期：'}{newsDate(eventDate)}</p>}
      {text.content.split(/\n+/).filter(p => p.trim()).map((paragraph,i) => <p key={i}>{paragraph}</p>)}
      {figures?.map(({id,image,caption})=><figure key={id}>
        {image ? <img src={image.url} alt={image.label} referrerPolicy="no-referrer"/> : <span>配图不可用</span>}
        {image && caption && locale==='zh' && <figcaption>{caption}</figcaption>}
      </figure>)}
      {body?.originalUrl && <p>{locale==='en' ? 'Original article' : '查看原文'}　{body.originalUrl}</p>}
    </section>
  </article>
}

export function NewsPreviewDialog(props:ArticleProps & {close:() => void; live?:boolean}) {
  const [share,setShare] = useState(false)
  const {site,text,cover,close,live} = props
  return <Dialog title={(live ? '当前公开' : '内部预览') + ' · ' + site.name} size="wide" close={close}>
    <div className={s.row} role="group" aria-label="预览内容">
      <button type="button" aria-pressed={!share} onClick={() => setShare(false)}>访客正文</button>
      <button type="button" aria-pressed={share} onClick={() => setShare(true)}>搜索与分享</button>
    </div>
    {share ? <div className={a.summary + ' ' + n.share}>
      {cover && <img alt="" src={cover} referrerPolicy="no-referrer"/>}
      <div><strong>{text.title}</strong><p>{newsSummaryText(text)}</p><small>{site.name}</small></div>
    </div> : <NewsArticle {...props}/>}
  </Dialog>
}

const articleFields = ['title','content','summary'] as const
const writingOrder = [...articleFields,'source'] as const

function CopyField({name,value,change,locale,readonly,summary}:{
  name:keyof NewsText; value:string; change:(value:string) => void; locale:NewsLocale; readonly:boolean; summary?:string
}) {
  const label = (locale === 'en' ? '英文' : '') + textFields[name]
  const attr = {'data-news-field':'/' + locale + '/' + name,value,readOnly:readonly,lang:locale,
    onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement>) => change(e.target.value)}
  return <label>{label}
    {name === 'summary' || name === 'content' ? <textarea {...attr} rows={name === 'content' ? 12 : 3}
      placeholder={name === 'summary' ? summary || '留空时取正文前 120 个字' : name === 'content' ? '在这里撰写正文，按回车分段' : undefined}/> : <input {...attr}/>}
  </label>
}

export function NewsEditor({library,site,entry,value,locked,change,write,review,back,backLabel,getVersions,saveState,readLatest,saveButton}:Props) {
  const {draft,translation,locale} = value
  const en = locale === 'en'
  const dirty = editingChanged(value,entry)
  const submitted = !!entry?.submitted.length
  const editable = !submitted && !entry?.withdrawn && (entry ? en ? entry.translate : entry.edit : library.create)
  const confirmSource = en && entry?.translationState === 'changed'
  const cover = coverFor(library,draft.cover)
  const source = en ? translation.source : draft.source
  const stories = library.ruilaiDesign ? ruilaiStories : library.carbonDesign ? carbonStories : library.groupDesign ? groupStories : undefined
  const origin = library.ruilaiDesign ? ruilaiStoryOrigin : library.carbonDesign ? carbonStoryOrigin : groupStoryOrigin
  const image = library.ruilaiDesign ? ruilaiStoryCover : library.carbonDesign ? carbonStoryCover : groupStoryCover
  const edition = library.ruilaiDesign ? '瑞来' : library.carbonDesign ? '碳材' : '股份'
  const article = {slug:draft.slug,category:draft.category,newsSource:source}
  const original = stories && origin(article)
  const artwork = original && image(article,locale)
  const coverUrl = draft.cover ? cover?.url ?? (entry && same(draft.cover,entry.draft.cover) ? entry.coverUrl : undefined)
    : artwork?.src
  const invalidCover = !!draft.cover && !cover
  const [preview,setPreview] = useState(false)
  const [restore,setRestore] = useState(false)
  const [history,setHistory] = useState<{versions:NewsVersion[];selected?:NewsVersion}>()
  const selected = history?.selected
  const historyButton = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef<'history'|'title'|null>(null)
  const [proof,setProof] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const terms = value.terms.split('\n').map(term => term.trim()).filter(Boolean)
  const invalidTerms = terms.length > 30 || terms.some(term => Array.from(term).length > 80) || terms.length !== new Set(terms).size
  const missing = terms.filter(term => !fieldNames.some(field => translation[field].includes(term)))
  const base = baseOf(library,entry)
  const proofReady = en && entry?.translationState === 'pending' && !dirty && editable
  const canReview = !!entry && !entry.withdrawn && !dirty && (entry.publish ||
    !submitted && (entry.edit || en && entry.translate && entry.canPublishEnglish && entry.translationState === 'checked'))
  function locate(path?:string) {
    if (!path) return
    const input = Array.from(root.current?.querySelectorAll<HTMLElement>('[data-news-field]') ?? [])
      .find(node => node.dataset.newsField === path)
    const details = input?.closest('details')
    if (details) details.open = true
    input?.focus()
  }
  useLayoutEffect(() => { locate(value.path) },[value.path,value.focusRequest,locale])
  useLayoutEffect(() => {
    // Loading history disables the opener. Saving also disables the title
    // until the updated draft has been read back.
    if (history || restore || locked || !returnFocus.current) return
    const target = returnFocus.current
    returnFocus.current = null
    if (document.activeElement !== document.body) return
    if (target === 'title') locate('/zh/title')
    else historyButton.current?.focus()
  }, [history,restore,locked])
  function confirmRestore(versionId?:string) {
    returnFocus.current = 'title'
    setHistory(undefined)
    setRestore(false)
    write({...base,action:'restore',...(versionId && {versionId})})
  }
  function patch(changes:Partial<NewsDraft>) { change({...value,draft:{...draft,...changes}}) }
  function switchLanguage(language:NewsLocale) {
    change({...value,locale:language,path:entry?.returned?.path})
  }
  function save() {
    if (locked || !editable || !(dirty || confirmSource)) return
    if (en) write({...base,action:'translate',translation,terms})
    else write({...base,action:'save',draft})
  }
  const returned = entry?.returned
  const returnedName = fieldNames.find(key => returned?.path.endsWith('/' + key))
  const returnedEnglish = returned?.path.startsWith('/en/')
  const displayTranslation = library.bilingual && entry?.translate && !entry.withdrawn
  return <div className={s.stack} ref={root}>
    <div className={n.bar} role="group" aria-label="稿件操作">
      <DraftStatus {...{value,entry,dirty,editable,readLatest}} state={saveState}/>
      <button type="button" data-return onClick={back} disabled={locked}>{backLabel}</button>
      <button type="button" onClick={() => setPreview(true)} disabled={locked}>
        <SymbolIcon name="visibility"/>访客预览
      </button>
      {displayTranslation && <button type="button" onClick={() => switchLanguage(en ? 'zh' : 'en')} disabled={locked || dirty}>
        <SymbolIcon name="translate"/>{en ? '返回原稿' : '翻译与校对'}
      </button>}
      {entry?.withdraw && !!entry.published.length && !entry.withdrawn && !dirty &&
        <button type="button" className={s.danger} disabled={locked} onClick={() => review('withdraw')}>撤回整稿</button>}
      {entry?.restore && entry.withdrawn &&
        <button type="button" className={s.primary} disabled={locked} onClick={() => setRestore(true)}>恢复为草稿</button>}
      {entry?.canRestoreText && !en && <button type="button" ref={historyButton} disabled={locked || dirty} onClick={async()=>{
        const versions=await getVersions()
        if (versions) {
          returnFocus.current = 'history'
          setHistory({versions})
        }
      }}>历史版本</button>}
      {entry && canReview && !proofReady && !confirmSource && <button type="button" className={s.primary} disabled={locked}
        onClick={() => review(entry.publish ? 'publish' : 'submit')}>{entry.publish ? '检查并发布' : '提交核对'}</button>}
      {proofReady && <button type="button" className={s.primary} disabled={locked || !!missing.length} onClick={() => setProof(true)}>
        标记校对完毕
      </button>}
      {editable && <button type="button" ref={saveButton} className={dirty || confirmSource || !entry ? s.primary : ''}
        disabled={locked || !(dirty || confirmSource) || (en ? invalidTerms : invalidCover)} onClick={save}>
        <SymbolIcon name="save"/>{en ? confirmSource ? '按当前原文保存译文' : '保存译文' : '保存草稿'}
      </button>}
    </div>
    {returned && returnedName && <Notice tone="warning">
      <strong>{returnedEnglish ? '英文' : '中文'}{textFields[returnedName]}已退回 · v{entry?.revision}</strong>
      <p>{returned.reason}</p><small>退回时的值　{(returnedEnglish ? entry?.translation : entry?.draft)?.[returnedName] || '（空）'}</small>
      {(en === returnedEnglish || displayTranslation) && <button type="button" className={s.action} disabled={locked || dirty && en !== returnedEnglish}
        onClick={() => en === returnedEnglish ? locate(returned.path) : switchLanguage(returnedEnglish ? 'en' : 'zh')}>定位问题</button>}
    </Notice>}
    {entry && submitted && <Notice>{names(entry.submitted)}已提交核对，核对结束前暂不能修改。</Notice>}
    {returned?.path==='/zh/body' && <Notice tone="warning">配图或原文链接已退回 · {returned.reason}</Notice>}
    {entry?.withdrawn && <Notice>已撤回，恢复后仅生成草稿，须重新核对和发布。</Notice>}
    {en && entry ? <section className={a.panel}>
      <div className={a.head}>
        <h2>原文与译文</h2>
        <div className={s.row}><small>中文原稿 · v{entry.revision}</small>
          {entry.translationState && <span className={n.tag} data-warning={entry.translationState !== 'checked'}>
            {newsTranslationLabels[entry.translationState]}
          </span>}
        </div>
      </div>
      <fieldset disabled={locked} className={n.translation}>
        {writingOrder.map(name => {
          const before = entry.original?.[name]
          const changed = before !== undefined && draft[name] !== before
          return <div className={n.pair} key={name}>
            <div><strong>中文{textFields[name]}</strong><p>{draft[name] || '（空）'}</p>
              {changed && <div className={n.previous}><strong>上次对照的原文</strong><p>{before || '（空）'}</p></div>}
            </div>
            <CopyField locale={locale} name={name} value={translation[name]} readonly={!editable}
              summary={name === 'summary' && !translation.summary ? newsSummaryText(translation) : undefined}
              change={next => change({...value,translation:{...translation,[name]:next}})}/>
          </div>
        })}
        <div className={n.pair}>
          <div><strong>本站术语</strong>
            {library.glossary.map(({zh,en:word},index) => <div className={s.split} key={index}>
              <span>{zh} · {word}</span>
              {editable && <button className={s.action} type="button" disabled={terms.includes(word) || terms.length >= 30}
                onClick={() => change({...value,terms:[...terms,word].join('\n')})}>{terms.includes(word) ? '已锁定' : '锁定术语'}</button>}
            </div>)}
            {!library.glossary.length && <small>暂无本站术语。</small>}
          </div>
          <label>译文须原样保留的英文术语
            <textarea readOnly={!editable} value={value.terms} rows={3} data-news-field="/terms"
              onChange={e => change({...value,terms:e.target.value})}/>
            <small>每行一个，最多 30 个，每个不超过 80 个字符。</small>
          </label>
        </div>
        {invalidTerms && <Notice tone="warning">术语重复、过长或数量超限，请调整后保存。</Notice>}
        {!!missing.length && <Notice tone="warning">译文尚未原样保留　{missing.join('、')}</Notice>}
        {entry.translationState === 'checked' && !entry.canPublishEnglish && !entry.edit && !entry.publish &&
          <small>中文原稿尚未公开或已修改。英文可随中文一同提交，中文公开后也可单独提交英文。</small>}
      </fieldset>
    </section> : <div className={a.layout}>
      <section className={a.panel}>
        <div className={a.head}><h2>中文原稿</h2>
          <label className={n.category}>本站栏目<select value={draft.category} disabled={locked || !editable} data-news-field="/category"
              onChange={e => patch({category:e.target.value as NewsDraft['category']})}>
              {Object.entries(newsCategories).map(([key,name]) => <option key={key} value={key}>{name}</option>)}
            </select></label>
          {entry && <small>v{entry.revision} · {statusOf(entry)}</small>}
        </div>
        <fieldset disabled={locked} className={n.copy}>
          {articleFields.map(name => <CopyField key={name} locale={locale} name={name} value={draft[name]} readonly={!editable}
            summary={name === 'summary' && !draft.summary ? newsSummaryText(draft) : undefined}
            change={next => patch({[name]:next})}/>)}
        </fieldset>
        <fieldset className={n.copy} disabled={locked || !editable}>
          <NewsBodyEditor body={draft.body} covers={library.covers} update={body=>patch({body})}/>
        </fieldset>
      </section>
      <div className={s.stack}>
        <section className={a.panel}>
          <div className={a.head}><h2>封面与刊发</h2></div>
          <fieldset className={n.copy} disabled={locked || !editable}>
            <NewsCoverPicker covers={library.covers} current={draft.cover} url={coverUrl} original={artwork?.src}
              invalid={invalidCover} choose={next => patch({cover:next})}/>
            {artwork && <small>当前文章地址和来源对应{edition}原报道。可另选本站图片，改用其他来源后不再带入定稿原图。</small>}
            {invalidCover && editable && <Notice tone="warning">原封面已变更或失效，请重选或改用文字版。</Notice>}
            <label className={s.check}><input type="checkbox" checked={draft.recommended} data-news-field="/recommended"
              onChange={e => patch({recommended:e.target.checked})}/>推荐这篇新闻</label>
          </fieldset>
          <fieldset className={n.copy} disabled={locked}>
            {stories && editable && !entry && <details><summary>引用已有报道</summary>
              <label>{edition}原报道
                <select value={original?.slug ?? ''} onChange={event => {
                  const story = stories.find(item => item.slug === event.target.value)
                  if (library.ruilaiDesign) {
                    const previous = ruilaiStoryOrigin(article)
                    const selected = ruilaiStories.find(item=>item.slug===event.target.value)
                    const value = (key:'title'|'summary'|'content'|'eventDate'|'publishedAt') =>
                      !draft[key] || draft[key]===previous?.[key] ? selected?.[key] ?? '' : draft[key]
                    patch({slug:selected?.slug ?? '',source:selected?.source ?? '',category:'company_news',
                      title:value('title'),summary:value('summary'),content:value('content'),
                      eventDate:value('eventDate'),publishedAt:value('publishedAt')})
                    return
                  }
                  if (story) patch({slug:story.slug,source:story.source,
                    title:!draft.title || draft.title === original?.title ? story.title : draft.title})
                  else if (original) patch({slug:'',source:'',title:draft.title === original.title ? '' : draft.title})
                }}>
                  <option value="">自行编写</option>
                  {stories.map(story => <option key={story.slug} value={story.slug}>{story.title}</option>)}
                </select>
                <small>{library.ruilaiDesign ? '选用原报道会带入可用的原文、日期和来源。' : '选用原报道会填写文章地址和来源。'}请逐项核对正文、日期、来源和配图，首次保存后文章地址固定。</small>
              </label></details>}
            <CopyField locale={locale} name="source" value={draft.source} readonly={!editable} change={source => patch({source})}/>
            <div className={n.pair}>
              <label>发生日（选填）<input type="date" data-news-field="/eventDate" readOnly={!editable}
                value={draft.eventDate} onChange={e => patch({eventDate:e.target.value})}/></label>
              <label>刊发日<input type="date" data-news-field="/publishedAt" readOnly={!editable}
                value={draft.publishedAt} onChange={e => patch({publishedAt:e.target.value})}/></label>
            </div>
            <small>{draft.body?.kind==='poster' ? '请先选好海报，填写标题、来源和刊发日。'
              : '提交前请填写标题、正文、来源和刊发日。'}发生日单独记录。</small>
            <details><summary>文章地址</summary>
              <label>路径标识<input data-news-field="/slug" value={draft.slug} readOnly={!!entry || !editable} placeholder="首次保存时自动生成"
                onChange={e => patch({slug:e.target.value})}/></label>
            </details>
          </fieldset>
        </section>
        <details className={a.panel + ' ' + n.impact} open>
          <summary>会影响哪里</summary>
          <small>正文、资讯列表、推荐、搜索和分享</small>
          {library.bilingual && <small>{dirty && entry?.translation ? '保存中文变更后，译文须重新核对。' :
            entry?.translationState ? '英文 · ' + newsTranslationLabels[entry.translationState] : '保存原稿后可安排译校。'}</small>}
          {entry?.attachments.map((name,i) => <small key={i}>关联附件 · {name}</small>)}
          {entry && entry.published.map(lang => {
            const link = articleLink(site.slug,entry,lang)
            return link && <a key={lang} href={link} target="_blank" rel="noopener noreferrer">
              查看已发布的{lang === 'zh' ? '中文' : '英文'}正文
            </a>
          })}
          {site.published && site.state === 'active' && entry && (entry.withdrawn || !!entry.published.length) &&
            <div className={s.row}>
              <a href={listHref(site.slug,'news','zh',{tab:'news'})} target="_blank" rel="noopener noreferrer">查看公开列表</a>
              <a href={'/sites/' + encodeURIComponent(site.slug)} target="_blank" rel="noopener noreferrer">查看首页推荐</a>
            </div>}
        </details>
      </div>
    </div>}
    {preview && <NewsPreviewDialog site={site} text={en ? translation : draft} date={draft.publishedAt} eventDate={draft.eventDate} locale={locale}
      body={draft.body} covers={library.covers} cover={coverUrl} close={() => setPreview(false)}/>}
    {history && <Dialog title="恢复中文原稿" close={()=>setHistory(undefined)} cycleFocus>
      <strong>{draft.title}</strong>
      {!history.versions.length ? <p>没有内容不同的历史版本。</p> : <>
        <label>选择历史版本
          <select value={selected?.id ?? ''} onChange={e=>setHistory({...history,
            selected:history.versions.find(v=>v.id===e.target.value)})}>
            <option value="">请选择</option>
            {history.versions.map(v=><option key={v.id} value={v.id}>
              #{v.id} · {new Date(v.createdAt).toLocaleString('zh-CN')} · {v.text.title}
            </option>)}
          </select>
        </label>
        {selected && <>
          {fieldNames.map(name=><div key={name}><b>{textFields[name]}</b>
            <p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{selected.text[name] || '（空）'}</p>
          </div>)}
          {!!selected.omittedAttachments.length && <Notice tone="warning">
            历史附件不随原稿恢复，已撤回或失效的文件仍不可下载。请重新核准后使用。
            <ul>{selected.omittedAttachments.map((title,i)=><li key={i}>{title}</li>)}</ul>
          </Notice>}
          <p>仅将以上中文文字恢复为新草稿。当前公开版、稿件类型、原文链接、附件、配图和封面保持不变，译文需重新核对。</p>
        </>}
      </>}
      <div className={s.row}>
        <button type="button" onClick={()=>setHistory(undefined)}>取消</button>
        <button type="button" className={s.primary} disabled={!selected || locked || dirty}
          onClick={()=>{
            if (!selected || !entry?.canRestoreText || locked || dirty) return
            confirmRestore(selected.id)
          }}>确认生成草稿</button>
      </div>
    </Dialog>}
    {restore && <Dialog title="恢复为草稿" close={() => setRestore(false)} cycleFocus>
      <strong>{draft.title}</strong><p>恢复后的内容仅供内部编辑，不会立即公开。</p>
      <button type="button" className={s.primary} onClick={() => confirmRestore()}>确认恢复</button>
    </Dialog>}
    {proof && <Dialog title="标记校对完毕" close={() => setProof(false)}>
      <strong>{draft.title} · v{entry?.revision}</strong><p>确认已按当前中文原稿核对英文和锁定术语。校对完成后仍需单独发布。</p>
      <button type="button" className={s.primary} onClick={() => {setProof(false);write({...base,action:'proof'})}}>确认校对完毕</button>
    </Dialog>}
  </div>
}

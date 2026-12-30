import { newsSummaryText, type NewsEntry, type NewsText } from '../../../lib/builder/news-contract'
import type { BuilderReply } from './contracts'
import { same } from './merge'
import type { NewsWrite } from './news-reader'
import { isObject } from './transport'

export type SaveState = 'saving'|'saved'|'failed'|'unknown'|'conflict'|'unverified'

// A duplicate slug can be corrected in place. An uncertain transport result
// must keep the original request and may not be submitted with a new key.
export function saveFailure({status,body}:BuilderReply):SaveState {
  if (status === 409) {
    const code = isObject(body) && body.code
    if (code === 'PATH_TAKEN') return 'failed'
    return code === 'STALE' ? 'conflict' : 'unverified'
  }
  return status >= 400 && status < 500 && status !== 408 && status !== 429 ? 'failed' : 'unknown'
}

// Mirror the plain-text normalization in news-input before comparing readback.
function normalized(input:NewsText) {
  const text = {title:input.title.trim(),source:input.source.trim(),
    content:input.content.replace(/\r\n?/g,'\n').trim(),summary:input.summary.replace(/\r\n?/g,'\n').trim()}
  return {...text,summary:newsSummaryText(text)}
}
export function matchesInput(command:Extract<NewsWrite,{action:'save'|'translate'}>,
  saved:Pick<NewsEntry,'draft'|'terms'|'translation'>) {
  if (command.action === 'translate') {
    return same(normalized(command.translation),saved.translation) && same(command.terms,saved.terms)
  }
  const {draft} = command
  const slug = !command.postId && !draft.slug ? saved.draft.slug : draft.slug
  const body = draft.body && {...draft.body,originalUrl:draft.body.originalUrl.trim(),
    images:draft.body.images.map(img=>({...img,caption:img.caption.trim()}))}
  return !!slug && same({...draft,...normalized(draft),...(body && {body}),slug},saved.draft)
}
